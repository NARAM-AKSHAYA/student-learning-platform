import { API_ORIGIN } from "../config";

import { useEffect, useState } from "react";
import "./LearningMaterials.css";

const API_URL = API_ORIGIN;

const ALLOWED_TYPES = [
  ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".txt",
  ".png", ".jpg", ".jpeg", ".webp", ".mp4"
];

const MAX_FILE_SIZE = 50 * 1024 * 1024;

function LearningMaterials() {
  const [courses, setCourses] = useState([]);
  const [materials, setMaterials] = useState([]);

  const [selectedCourse, setSelectedCourse] = useState("");
  const [search, setSearch] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);

  const [coursesLoading, setCoursesLoading] = useState(true);
  const [materialsLoading, setMaterialsLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const getHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem("token")}`
  });

  // LOAD INSTRUCTOR COURSES
  const fetchCourses = async () => {
    try {
      setCoursesLoading(true);

      const response = await fetch(
        `${API_URL}/api/instructor/courses`,
        {
          headers: getHeaders()
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to load courses.");
      }

      setCourses(data.courses || []);

    } catch (err) {
      setError(err.message);
    } finally {
      setCoursesLoading(false);
    }
  };

  // LOAD LEARNING MATERIALS
  const fetchMaterials = async () => {
    try {
      setMaterialsLoading(true);
      setError("");

      const params = new URLSearchParams();

      if (search.trim()) {
        params.set("search", search.trim());
      }

      if (selectedCourse) {
        params.set("course_id", selectedCourse);
      }

      const response = await fetch(
        `${API_URL}/api/instructor/materials?${params.toString()}`,
        {
          headers: getHeaders()
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to load learning materials."
        );
      }

      setMaterials(data.materials || []);

    } catch (err) {
      setError(err.message);
    } finally {
      setMaterialsLoading(false);
    }
  };

  useEffect(() => {
    fetchCourses();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchMaterials();
    }, 300);

    return () => clearTimeout(timer);
  }, [search, selectedCourse]);

  // SELECT FILE
  const handleFileChange = (event) => {
    const file = event.target.files?.[0];

    setError("");
    setSuccess("");

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const extension = file.name
      .slice(file.name.lastIndexOf("."))
      .toLowerCase();

    if (!ALLOWED_TYPES.includes(extension)) {
      setError("Unsupported file format. Please select an allowed document, image or MP4 video.");
      event.target.value = "";
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setError("File size must not exceed 50 MB.");
      event.target.value = "";
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  // UPLOAD MATERIAL
  const handleUpload = async (event) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!selectedCourse) {
      setError("Please select a course.");
      return;
    }

    if (!title.trim()) {
      setError("Please enter a material title.");
      return;
    }

    if (!selectedFile) {
      setError("Please select a file.");
      return;
    }

    const formData = new FormData();

    formData.append("course_id", selectedCourse);
    formData.append("title", title.trim());
    formData.append("content_text", description.trim());
    formData.append("file", selectedFile);

    try {
      setUploading(true);

      const response = await fetch(
        `${API_URL}/api/instructor/materials`,
        {
          method: "POST",
          headers: getHeaders(),
          body: formData
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Material upload failed."
        );
      }

      setSuccess("Learning material uploaded successfully!");

      setTitle("");
      setDescription("");
      setSelectedFile(null);

      const fileInput = document.getElementById(
        "learning-material-file"
      );

      if (fileInput) fileInput.value = "";

      await fetchMaterials();

    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  // DOWNLOAD MATERIAL
  const handleDownload = async (material) => {
    try {
      setError("");
      setSuccess("");

      const response = await fetch(
        `${API_URL}/api/instructor/materials/${material.id}/download`,
        {
          headers: getHeaders()
        }
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || "Download failed.");
      }

      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = material.title + "." + material.material_type;
      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(downloadUrl);

      setSuccess("Download started.");

    } catch (err) {
      setError(err.message);
    }
  };

  // DELETE MATERIAL
  const handleDelete = async (material) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${material.title}"?`
    );

    if (!confirmed) return;

    try {
      setDeletingId(material.id);
      setError("");
      setSuccess("");

      const response = await fetch(
        `${API_URL}/api/instructor/materials/${material.id}`,
        {
          method: "DELETE",
          headers: getHeaders()
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to delete material.");
      }

      setSuccess("Learning material deleted successfully.");

      await fetchMaterials();

    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  };

  // FILE SIZE FORMAT
  const formatFileSize = (bytes) => {
    if (!bytes) return "0 KB";

    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
      : `${(bytes / 1024).toFixed(1)} KB`;
  };

  const getFileIcon = (type) => {
    const extension = (type || "").toLowerCase();

    if (extension === "pdf") return "📕";
    if (["doc", "docx"].includes(extension)) return "📘";
    if (["ppt", "pptx"].includes(extension)) return "📙";
    if (["png", "jpg", "jpeg", "webp"].includes(extension)) return "🖼️";
    if (extension === "mp4") return "🎬";
    return "📄";
  };

  return (
    <div className="learning-materials">

      {/* PAGE HEADING */}
      <div className="lm-heading">
        <div>
          <h1>Learning Materials</h1>
          <p>
            Upload and manage documents, images and videos
            for your assigned courses.
          </p>
        </div>

        <div className="lm-total">
          {materials.length} Materials
        </div>
      </div>

      {/* NOTIFICATIONS */}
      {error && (
        <div className="lm-alert lm-alert-error">
          {error}
        </div>
      )}

      {success && (
        <div className="lm-alert lm-alert-success">
          {success}
        </div>
      )}

      {/* UPLOAD FORM */}
      <div className="lm-upload-card">

        <div className="lm-section-heading">
          <h2>Upload New Material</h2>
          <p>Add a resource to one of your assigned courses.</p>
        </div>

        <form onSubmit={handleUpload}>

          <div className="lm-form-grid">

            <div className="lm-form-group">
              <label htmlFor="lm-course">
                Select Course *
              </label>

              <select
                id="lm-course"
                value={selectedCourse}
                onChange={(e) => setSelectedCourse(e.target.value)}
                required
                disabled={coursesLoading}
              >
                <option value="">
                  {coursesLoading ? "Loading courses..." : "Choose a course"}
                </option>

                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="lm-form-group">
              <label htmlFor="lm-title">
                Material Title *
              </label>

              <input
                id="lm-title"
                type="text"
                placeholder="Enter material title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                required
              />
            </div>

            <div className="lm-form-group lm-full-width">
              <label htmlFor="lm-description">
                Description
              </label>

              <textarea
                id="lm-description"
                placeholder="Describe this learning material..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />
            </div>

            <div className="lm-form-group lm-full-width">
              <label htmlFor="learning-material-file">
                Select File *
              </label>

              <input
                id="learning-material-file"
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.mp4"
                onChange={handleFileChange}
                required
              />

              <small>
                PDF, DOC, DOCX, PPT, PPTX, TXT, PNG, JPG,
                WEBP and MP4. Maximum size: 50 MB.
              </small>

              {selectedFile && (
                <div className="lm-selected-file">
                  <span>📎 {selectedFile.name}</span>
                  <span>{formatFileSize(selectedFile.size)}</span>
                </div>
              )}
            </div>

          </div>

          <div className="lm-upload-actions">
            <button
              type="submit"
              className="lm-primary-button"
              disabled={
                uploading ||
                coursesLoading ||
                courses.length === 0
              }
            >
              {uploading ? "Uploading..." : "Upload Material"}
            </button>
          </div>

        </form>
      </div>

      {/* MATERIAL LIST */}
      <div className="lm-list-card">

        <div className="lm-list-heading">
          <div>
            <h2>Uploaded Materials</h2>
            <p>View and manage your uploaded resources.</p>
          </div>
        </div>

        {/* FILTERS */}
        <div className="lm-filters">

          <input
            type="text"
            placeholder="Search materials by title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <select
            value={selectedCourse}
            onChange={(e) => setSelectedCourse(e.target.value)}
          >
            <option value="">All Courses</option>

            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>

        </div>

        {/* LOADING */}
        {materialsLoading && (
          <div className="lm-empty">
            Loading learning materials...
          </div>
        )}

        {/* EMPTY */}
        {!materialsLoading && materials.length === 0 && (
          <div className="lm-empty">
            <span>📚</span>
            <h3>No Learning Materials Found</h3>
            <p>
              Upload your first learning resource using the form above.
            </p>
          </div>
        )}

        {/* TABLE */}
        {!materialsLoading && materials.length > 0 && (
          <div className="lm-table-wrapper">

            <table className="lm-table">

              <thead>
                <tr>
                  <th>Material</th>
                  <th>Course</th>
                  <th>Type</th>
                  <th>Uploaded Date</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {materials.map((material) => (
                  <tr key={material.id}>

                    <td>
                      <div className="lm-material-name">
                        <span className="lm-file-icon">
                          {getFileIcon(material.material_type)}
                        </span>

                        <div>
                          <strong>{material.title}</strong>
                          <small>
                            {material.content_text || "No description"}
                          </small>
                        </div>
                      </div>
                    </td>

                    <td>{material.course_title}</td>

                    <td>
                      <span className="lm-type">
                        {material.material_type?.toUpperCase()}
                      </span>
                    </td>

                    <td>
                      {material.created_at
                        ? new Date(material.created_at).toLocaleDateString()
                        : "Not available"}
                    </td>

                    <td>
                      <div className="lm-actions">

                        <button
                          type="button"
                          className="lm-download-button"
                          onClick={() => handleDownload(material)}
                        >
                          Download
                        </button>

                        <button
                          type="button"
                          className="lm-delete-button"
                          onClick={() => handleDelete(material)}
                          disabled={deletingId === material.id}
                        >
                          {deletingId === material.id
                            ? "Deleting..."
                            : "Delete"}
                        </button>

                      </div>
                    </td>

                  </tr>
                ))}
              </tbody>

            </table>

          </div>
        )}

      </div>

    </div>
  );
}

export default LearningMaterials;
