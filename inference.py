
import numpy as np
import librosa
import torch
from pathlib import Path

from AASIST import Model


# --------------------------------------------------
# Configuration
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "AASIST.pth"

DEVICE = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

CONFIG = {
    "architecture": "AASIST",
    "nb_samp": 64600,
    "first_conv": 128,
    "filts": [70, [1, 32], [32, 32], [32, 64], [64, 64]],
    "gat_dims": [64, 32],
    "pool_ratios": [0.5, 0.7, 0.5, 0.5],
    "temperatures": [2.0, 2.0, 100.0, 100.0]
}


# --------------------------------------------------
# Load model
# --------------------------------------------------

if not MODEL_PATH.exists():
    raise FileNotFoundError(
        f"AASIST model checkpoint not found: {MODEL_PATH}"
    )

model = Model(CONFIG).to(DEVICE)

state_dict = torch.load(
    MODEL_PATH,
    map_location=DEVICE
)

model.load_state_dict(state_dict)
model.eval()


# --------------------------------------------------
# Audio validation and preprocessing
# --------------------------------------------------

def load_audio(audio_path):
    """
    Load audio, convert it to 16 kHz mono,
    and reject empty, invalid, or near-silent recordings.
    """

    try:
        audio, sr = librosa.load(
            audio_path,
            sr=16000,
            mono=True
        )
    except Exception as e:
        raise ValueError(
            f"Invalid or unsupported audio file: {e}"
        ) from e

    if len(audio) == 0:
        raise ValueError("Audio file is empty.")

    if not np.all(np.isfinite(audio)):
        raise ValueError(
            "Audio contains invalid numerical values."
        )

    audio_rms = float(np.sqrt(np.mean(audio ** 2)))

    if audio_rms < 1e-5:
        raise ValueError(
            "No usable audio detected. Please upload a recording containing speech."
        )

    return audio


# --------------------------------------------------
# Voice deepfake detection
# --------------------------------------------------

def detect_voice(audio_path):
    """
    Analyse audio using the AASIST model.

    Class 0 = SPOOF
    Class 1 = BONAFIDE

    Returns:
        prediction
        spoof_probability
        bonafide_probability
        number_of_chunks
        chunks
    """

    audio = load_audio(audio_path)

    chunk_size = CONFIG["nb_samp"]

    chunks = []

    for start in range(0, len(audio), chunk_size):

        chunk = audio[start:start + chunk_size]

        if len(chunk) == 0:
            continue

        # Pad the final short chunk instead of repeating
        # the entire recording multiple times.
        if len(chunk) < chunk_size:
            padding = chunk_size - len(chunk)

            chunk = np.pad(
                chunk,
                (0, padding),
                mode="constant"
            )

        chunks.append(chunk)

    if not chunks:
        raise ValueError("No valid audio chunks could be created.")

    chunk_results = []

    for i, chunk in enumerate(chunks):

        x = torch.tensor(
            chunk,
            dtype=torch.float32
        )

        x = x.unsqueeze(0).to(DEVICE)

        with torch.no_grad():

            _, output = model(x)

        if output.ndim != 2 or output.shape[1] != 2:
            raise RuntimeError(
                "Unexpected AASIST model output shape."
            )

        probabilities = torch.softmax(
            output,
            dim=1
        )

        spoof_probability = float(probabilities[0, 0].item())
        bonafide_probability = float(probabilities[0, 1].item())

        if not (
            np.isfinite(spoof_probability)
            and np.isfinite(bonafide_probability)
        ):
            raise RuntimeError(
                "Model returned invalid probability values."
            )

        prediction = (
            "BONAFIDE"
            if bonafide_probability >= 0.5
            else "SPOOF"
        )

        chunk_results.append({
            "chunk": i + 1,
            "spoof_probability": spoof_probability,
            "bonafide_probability": bonafide_probability,
            "prediction": prediction
        })

    average_spoof = float(np.mean([
        result["spoof_probability"]
        for result in chunk_results
    ]))

    average_bonafide = float(np.mean([
        result["bonafide_probability"]
        for result in chunk_results
    ]))

    final_prediction = (
        "BONAFIDE"
        if average_bonafide >= 0.5
        else "SPOOF"
    )

    return {
        "prediction": final_prediction,
        "spoof_probability": average_spoof,
        "bonafide_probability": average_bonafide,
        "number_of_chunks": len(chunks),
        "chunks": chunk_results
    }
