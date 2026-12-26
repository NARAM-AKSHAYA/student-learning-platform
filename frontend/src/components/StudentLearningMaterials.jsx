import { API_BASE_URL, API_ORIGIN as SHARED_API_ORIGIN } from "../config";

import { useEffect, useState } from "react";
import "./StudentLearningMaterials.css";

const API_URL = API_BASE_URL;

function StudentLearningMaterials() {
    const [materials, setMaterials] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [selectedType, setSelectedType] = useState("all");
    const [downloadingId, setDownloadingId] = useState(null);

    // Fetch materials belonging to enrolled courses
    const fetchMaterials = async () => {
        try {
            setLoading(true);
            setError("");

            const token = localStorage.getItem("token");

            if (!token) {
                throw new Error("Please log in to access learning materials.");
            }

            const response = await fetch(
                `${API_URL}/student/materials`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Unable to load learning materials."
                );
            }

            setMaterials(data.materials || []);

        } catch (err) {
            setError(err.message || "Failed to load materials.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchMaterials();
    }, []);

    // Search and filter materials
    const filteredMaterials = materials.filter((material) => {
        const searchText = search.toLowerCase().trim();

        const matchesSearch =
            (material.title || "").toLowerCase().includes(searchText) ||
            (material.course_title || "").toLowerCase().includes(searchText);

        const matchesType =
            selectedType === "all" ||
            (material.material_type || "").toLowerCase() === selectedType;

        return matchesSearch && matchesType;
    });

    // Download or open a material
    const openMaterial = async (material) => {
        try {
            const token = localStorage.getItem("token");

            if (!token) {
                throw new Error("Please log in again.");
            }

            // Protected backend download
            if (material.download_url) {
                setDownloadingId(material.id);

                const API_ORIGIN = SHARED_API_ORIGIN;

const downloadPath = material.download_url.startsWith("http")
    ? material.download_url
    : material.download_url.startsWith("/api/")
        ? `${API_ORIGIN}${material.download_url}`
        : `${API_URL}/${material.download_url.replace(/^\/+/, "")}`;

                const response = await fetch(downloadPath, {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                });

                if (!response.ok) {
                    const data = await response.json().catch(() => ({}));

                    throw new Error(
                        data.message || "Unable to download this material."
                    );
                }

                const blob = await response.blob();
                const objectUrl = window.URL.createObjectURL(blob);

                const link = document.createElement("a");
                link.href = objectUrl;
                link.download =
                    material.title || `learning-material-${material.id}`;

                document.body.appendChild(link);
                link.click();
                link.remove();

                window.URL.revokeObjectURL(objectUrl);
                return;
            }

            // External links
            if (
                material.file_url &&
                /^https?:\/\//i.test(material.file_url)
            ) {
                window.open(
                    material.file_url,
                    "_blank",
                    "noopener,noreferrer"
                );
                return;
            }

            // Text-based learning material
            if (material.content_text) {
                const blob = new Blob(
                    [material.content_text],
                    { type: "text/plain;charset=utf-8" }
                );

                const objectUrl = window.URL.createObjectURL(blob);

                window.open(
                    objectUrl,
                    "_blank",
                    "noopener,noreferrer"
                );

                setTimeout(() => {
                    window.URL.revokeObjectURL(objectUrl);
                }, 60000);

                return;
            }

            throw new Error("No material content is available.");

        } catch (err) {
            alert(err.message || "Unable to open material.");
        } finally {
            setDownloadingId(null);
        }
    };

    // Material icons
    const getMaterialIcon = (type) => {
        const icons = {
            pdf: "📕",
            document: "📄",
            video: "🎥",
            link: "🔗",
            text: "📝",
            ppt: "📊",
            presentation: "📊"
        };

        return icons[(type || "").toLowerCase()] || "📚";
    };

    // Button label
    const getButtonLabel = (material) => {
        if (downloadingId === material.id) {
            return "Downloading...";
        }

        if (material.content_text && !material.download_url) {
            return "View Material →";
        }

        if (
            material.material_type === "link" &&
            material.file_url &&
            /^https?:\/\//i.test(material.file_url)
        ) {
            return "Open Link →";
        }

        return "Download Material ↓";
    };

    return (
        <div className="student-materials">

            <div className="materials-heading">
                <div>
                    <h2>Learning Materials</h2>
                    <p>
                        Access study materials from your enrolled courses.
                    </p>
                </div>

                <div className="materials-count">
                    {materials.length} Materials
                </div>
            </div>

            <div className="materials-toolbar">

                <div className="materials-search">
                    <span>⌕</span>

                    <input
                        type="text"
                        placeholder="Search materials or courses..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>

                <select
                    value={selectedType}
                    onChange={(e) => setSelectedType(e.target.value)}
                >
                    <option value="all">All Types</option>
                    <option value="pdf">PDF</option>
                    <option value="document">Document</option>
                    <option value="video">Video</option>
                    <option value="link">Link</option>
                    <option value="text">Text</option>
                    <option value="ppt">PPT</option>
                    <option value="presentation">Presentation</option>
                </select>

                <button
                    onClick={fetchMaterials}
                    disabled={loading}
                >
                    ↻ Refresh
                </button>

            </div>

            {loading ? (

                <div className="materials-message">
                    Loading learning materials...
                </div>

            ) : error ? (

                <div className="materials-error">
                    {error}

                    <button onClick={fetchMaterials}>
                        Retry
                    </button>
                </div>

            ) : filteredMaterials.length === 0 ? (

                <div className="materials-empty">
                    <div className="empty-icon">📚</div>

                    <h3>No Learning Materials Found</h3>

                    <p>
                        {materials.length === 0
                            ? "Your instructors have not uploaded materials for your enrolled courses yet."
                            : "Try changing your search or material type filter."}
                    </p>
                </div>

            ) : (

                <div className="materials-grid">

                    {filteredMaterials.map((material) => (
                        <div
                            className="material-card"
                            key={material.id}
                        >

                            <div className="material-card-top">

                                <div className="material-icon">
                                    {getMaterialIcon(material.material_type)}
                                </div>

                                <span className="material-type">
                                    {material.material_type || "Material"}
                                </span>

                            </div>

                            <h3>{material.title}</h3>

                            <p className="material-course">
                                {material.course_title}
                            </p>

                            <p className="material-date">
                                Uploaded:{" "}
                                {material.created_at
                                    ? new Date(
                                        material.created_at
                                    ).toLocaleDateString()
                                    : "Date unavailable"}
                            </p>

                            <button
                                className="open-material-btn"
                                onClick={() => openMaterial(material)}
                                disabled={
                                    downloadingId === material.id ||
                                    (
                                        !material.download_url &&
                                        !material.file_url &&
                                        !material.content_text
                                    )
                                }
                            >
                                {getButtonLabel(material)}
                            </button>

                        </div>
                    ))}

                </div>
            )}

        </div>
    );
}

export default StudentLearningMaterials;
