
"use strict";

const API_BASE = "http://127.0.0.1:8000/api";

const $ = (id) => document.getElementById(id);

let selectedAudio = null;

// -------------------- UTILITIES --------------------

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? "—"
        : date.toLocaleString();
}

function percentage(value) {
    const number = Number(value);
    return Number.isFinite(number)
        ? `${(number * 100).toFixed(1)}%`
        : "Unavailable";
}

function riskBadge(level) {
    const safe = String(level || "UNKNOWN").toUpperCase();

    return `<span class="risk risk-${escapeHTML(safe)}">
        ${escapeHTML(safe)}
    </span>`;
}

function showMessage(element, message, type = "success") {
    if (!element) return;

    element.textContent = message;
    element.className = type === "error"
        ? "error-text"
        : "success-text";
}

async function apiRequest(path, options = {}) {
    const response = await fetch(`${API_BASE}${path}`, options);

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.error ||
            data.detail ||
            `Server returned HTTP ${response.status}`
        );
    }

    return data;
}

// -------------------- NAVIGATION --------------------

function navigate(page) {
    document.querySelectorAll(".page").forEach(section => {
        section.classList.toggle("active", section.id === page);
    });

    document.querySelectorAll("[data-page]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.page === page
        );
    });

    const titles = {
        dashboard: "Dashboard Overview",
        analysis: "Voice Analysis",
        numbers: "Number Intelligence",
        history: "Analysis History"
    };

    if ($("page-title")) {
        $("page-title").textContent =
            titles[page] || "SonicVerify";
    }

    if (page === "dashboard") loadDashboard();
    if (page === "history") loadHistory();
}

document.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
        navigate(button.dataset.page);
    });
});

document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => {
        navigate(button.dataset.go);
    });
});

// -------------------- BACKEND STATUS --------------------

async function loadStatus() {
    if ($("backend-status")) {
        $("backend-status").textContent = "Checking...";
    }

    if ($("model-status")) {
        $("model-status").textContent = "Checking...";
    }

    try {
        const data = await apiRequest("/health");

        if ($("backend-status")) {
            $("backend-status").textContent =
                data.status === "ok" ? "ONLINE" : "CHECK";
        }

        if ($("model-status")) {
            $("model-status").textContent =
                String(data.model_status || "UNKNOWN").toUpperCase();
        }

    } catch (error) {
        if ($("backend-status")) {
            $("backend-status").textContent = "OFFLINE";
        }

        if ($("model-status")) {
            $("model-status").textContent = "UNAVAILABLE";
        }

        console.error("Health check failed:", error);
    }
}

if ($("refresh-status")) {
    $("refresh-status").addEventListener("click", loadStatus);
}

// -------------------- ANALYSIS HISTORY --------------------

async function loadHistory() {
    const table = $("history-table");

    if (table) {
        table.innerHTML =
            '<tr><td colspan="6">Loading history...</td></tr>';
    }

    try {
        const data = await apiRequest("/analysis/history");
        const items = data.items || [];

        if (table) {
            if (!items.length) {
                table.innerHTML =
                    '<tr><td colspan="6">No analyses recorded yet.</td></tr>';
            } else {
                table.innerHTML = items.map(item => `
                    <tr>
                        <td>${escapeHTML(item.id)}</td>
                        <td>${escapeHTML(item.phone_number || "Not provided")}</td>
                        <td>${percentage(item.synthetic_probability)}</td>
                        <td>${percentage(item.final_risk_score)}</td>
                        <td>${riskBadge(item.risk_level)}</td>
                        <td>${escapeHTML(formatDate(item.created_at))}</td>
                    </tr>
                `).join("");
            }
        }

        return items;

    } catch (error) {
        console.error("History error:", error);

        if (table) {
            table.innerHTML =
                `<tr><td colspan="6">${escapeHTML(error.message)}</td></tr>`;
        }

        return [];
    }
}

// -------------------- DASHBOARD --------------------

async function loadDashboard() {
    const items = await loadHistory();

    if ($("total-analyses")) {
        $("total-analyses").textContent = items.length;
    }

    if ($("high-risk")) {
        $("high-risk").textContent =
            items.filter(item =>
                String(item.risk_level).toUpperCase() === "HIGH"
            ).length;
    }

    if ($("reported-numbers")) {
        $("reported-numbers").textContent = "—";
    }

    if ($("recent-table")) {
        $("recent-table").innerHTML = items.length
            ? items.slice(0, 5).map(item => `
                <tr>
                    <td>${escapeHTML(item.id)}</td>
                    <td>${escapeHTML(item.phone_number || "Not provided")}</td>
                    <td>${percentage(item.final_risk_score)}</td>
                    <td>${riskBadge(item.risk_level)}</td>
                    <td>${escapeHTML(formatDate(item.created_at))}</td>
                </tr>
            `).join("")
            : '<tr><td colspan="5">No recent analyses.</td></tr>';
    }
}

if ($("refresh-history")) {
    $("refresh-history").addEventListener("click", loadHistory);
}

// -------------------- AUDIO UPLOAD --------------------

const fileInput = $("audio-file");
const dropArea = $("drop-area");

function selectAudio(file) {
    if (!file) return;

    const allowed = /\.(wav|mp3|m4a)$/i;

    if (!allowed.test(file.name)) {
        selectedAudio = null;

        if ($("file-name")) {
            $("file-name").textContent =
                "Unsupported format. Use WAV, MP3 or M4A.";
        }

        return;
    }

    const maxSize = 25 * 1024 * 1024;

    if (file.size > maxSize) {
        selectedAudio = null;

        if ($("file-name")) {
            $("file-name").textContent =
                "File exceeds the 25 MB limit.";
        }

        return;
    }

    selectedAudio = file;

    if ($("file-name")) {
        $("file-name").textContent =
            `Selected: ${file.name}`;
    }
}

if ($("browse-btn") && fileInput) {
    $("browse-btn").addEventListener("click", () => {
        fileInput.click();
    });

    fileInput.addEventListener("change", () => {
        selectAudio(fileInput.files[0]);
    });
}

if (dropArea) {
    dropArea.addEventListener("dragover", event => {
        event.preventDefault();
        dropArea.classList.add("dragover");
    });

    dropArea.addEventListener("dragleave", () => {
        dropArea.classList.remove("dragover");
    });

    dropArea.addEventListener("drop", event => {
        event.preventDefault();
        dropArea.classList.remove("dragover");

        selectAudio(event.dataTransfer.files[0]);
    });
}

// -------------------- VOICE ANALYSIS --------------------

if ($("analyze-btn")) {
    $("analyze-btn").addEventListener("click", async () => {
        const button = $("analyze-btn");
        const message = $("analysis-message");
        const result = $("analysis-result");

        if (!selectedAudio) {
            if (message) {
                message.textContent =
                    "Please select an audio file first.";
            }
            return;
        }

        const formData = new FormData();

        // Exact field names from app/api/analysis.py
        formData.append("audio", selectedAudio);

        formData.append(
            "financial_request",
            $("financial-request")?.value === "true" ? "true" : "false"
        );

        const identity = $("identity-claim")?.value?.trim() || "";

        formData.append("identity_claim", identity);

        button.disabled = true;
        button.textContent = "Analyzing...";

        if (message) {
            message.textContent =
                "Analyzing audio. Please wait...";
        }

        if (result) {
            result.classList.add("hidden");
            result.innerHTML = "";
        }

        try {
            const data = await apiRequest("/analyze", {
                method: "POST",
                body: formData
            });

            const voice = data.voice_analysis || {};
            const risk = data.risk_assessment || {};

            const reasons = Array.isArray(risk.reasons)
                ? risk.reasons
                : [];

            const reasonsHTML = reasons.length
                ? reasons.map(reason =>
                    `<li>${escapeHTML(reason)}</li>`
                ).join("")
                : "<li>No additional reasons provided.</li>";

            if (result) {
                result.innerHTML = `
                    <div class="result-card">
                        <h3>Voice Analysis Results</h3>

                        <p>
                            Analysis ID:
                            <strong>${escapeHTML(data.analysis_id)}</strong>
                        </p>

                        <div class="result-line">
                            <span>Model status</span>
                            <strong>${escapeHTML(voice.model_status || "Unknown")}</strong>
                        </div>

                        <div class="result-line">
                            <span>Synthetic probability</span>
                            <strong>${percentage(voice.synthetic_probability)}</strong>
                        </div>

                        <div class="result-line">
                            <span>Authentic probability</span>
                            <strong>${percentage(voice.authentic_probability)}</strong>
                        </div>

                        <div class="result-line">
                            <span>Confidence</span>
                            <strong>${percentage(voice.confidence)}</strong>
                        </div>

                        <hr>

                        <h3>Risk Assessment</h3>

                        <div class="result-line">
                            <span>Risk score</span>
                            <strong>${percentage(risk.risk_score)}</strong>
                        </div>

                        <div class="result-line">
                            <span>Risk level</span>
                            <strong>${riskBadge(risk.risk_level)}</strong>
                        </div>

                        <div class="result-line">
                            <span>Security action</span>
                            <strong>${escapeHTML(data.security_action || "Not specified")}</strong>
                        </div>

                        <div class="result-line">
                            <span>Verification required</span>
                            <strong>${data.verification_required ? "Yes" : "No"}</strong>
                        </div>

                        <h4>Assessment summary</h4>
                        <p>${escapeHTML(risk.summary || voice.summary || "No summary available.")}</p>

                        <h4>Reasons</h4>
                        <ul>${reasonsHTML}</ul>

                        <h4>Recommendation</h4>
                        <p>${escapeHTML(data.recommendation || "No recommendation available.")}</p>

                        <p class="notice">
                            ${escapeHTML(data.disclaimer || "Model estimates are not proof of fraud. Verify suspicious requests independently.")}
                        </p>
                    </div>
                `;

                result.classList.remove("hidden");
            }

            if (message) {
                message.textContent = "Analysis completed successfully.";
            }

            await loadDashboard();

        } catch (error) {
            console.error("Analysis failed:", error);

            if (message) {
                message.textContent =
                    `Analysis failed: ${error.message}`;
            }

        } finally {
            button.disabled = false;
            button.textContent = "Analyze Recording";
        }
    });
}

// -------------------- PHONE NUMBER LOOKUP --------------------

if ($("lookup-form")) {
    $("lookup-form").addEventListener("submit", async event => {
        event.preventDefault();

        const number = $("lookup-phone").value.trim();
        const result = $("lookup-result");

        if (!number) {
            showMessage(result, "Enter a phone number.", "error");
            return;
        }

        result.innerHTML = "Checking number...";

        try {
            const data = await apiRequest(
                `/numbers/${encodeURIComponent(number)}`
            );

            result.innerHTML = `
                <div class="result-card">
                    <h3>Number Intelligence</h3>

                    <div class="result-line">
                        <span>Phone number</span>
                        <strong>${escapeHTML(data.phone_number)}</strong>
                    </div>

                    <div class="result-line">
                        <span>Community reported</span>
                        <strong>${data.reported ? "Yes" : "No"}</strong>
                    </div>

                    <div class="result-line">
                        <span>Report count</span>
                        <strong>${escapeHTML(data.report_count)}</strong>
                    </div>

                    <div class="result-line">
                        <span>Risk level</span>
                        <strong>${riskBadge(data.risk_level)}</strong>
                    </div>

                    <div class="result-line">
                        <span>Categories</span>
                        <strong>${escapeHTML((data.categories || []).join(", ") || "None")}</strong>
                    </div>

                    <div class="result-line">
                        <span>Last reported</span>
                        <strong>${escapeHTML(formatDate(data.last_reported))}</strong>
                    </div>

                    <p class="notice">${escapeHTML(data.message || "")}</p>
                </div>
            `;

        } catch (error) {
            showMessage(result, error.message, "error");
        }
    });
}

// -------------------- COMMUNITY NUMBER REPORT --------------------

if ($("report-form")) {
    $("report-form").addEventListener("submit", async event => {
        event.preventDefault();

        const result = $("report-result");

        const payload = {
            phone_number: $("report-phone").value.trim(),
            category: $("report-category").value,
            description: $("report-description").value.trim()
        };

        if (!payload.phone_number || !payload.category) {
            showMessage(
                result,
                "Phone number and category are required.",
                "error"
            );
            return;
        }

        try {
            const data = await apiRequest("/numbers/report", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            });

            showMessage(
                result,
                `${data.message} Report ID: ${data.report_id}`
            );

            $("report-form").reset();

        } catch (error) {
            showMessage(result, error.message, "error");
        }
    });
}

// -------------------- INITIALIZATION --------------------

document.addEventListener("DOMContentLoaded", () => {
    loadStatus();
    loadDashboard();
});
