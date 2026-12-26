import { API_ORIGIN } from "../config";

import { useEffect, useState } from "react";
import "./CourseManagement.css";

function CourseManagement() {
  const token = localStorage.getItem("token");

  const [courses, setCourses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [instructors, setInstructors] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const emptyForm = {
    title: "",
    description: "",
    category_id: "",
    instructor_id: "",
    status: "draft",
  };

  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);

  const [newCategory, setNewCategory] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);

  // Common API request
  const apiRequest = async (endpoint, options = {}) => {
    const response = await fetch(`${API_ORIGIN}${endpoint}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "API request failed");
    }

    return data;
  };

  // Load courses, categories and instructors
  const fetchData = async () => {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams();

      if (search.trim()) {
        params.append("search", search.trim());
      }

      params.append("status", statusFilter);

      const [courseData, categoryData, instructorData] =
        await Promise.all([
          apiRequest(`/api/admin/courses?${params.toString()}`),
          apiRequest("/api/admin/course-categories"),
          apiRequest(
            "/api/admin/users?role=instructor&status=active"
          ),
        ]);

      setCourses(courseData.courses || []);
      setCategories(categoryData.categories || []);
      setInstructors(instructorData.users || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [search, statusFilter]);

  // Update form values
  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Open form for a new course
  const openAddForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setError("");
    setMessage("");
    setShowForm(true);
  };

  // Open form to edit an existing course
  const handleEdit = (course) => {
    setForm({
      title: course.title || "",
      description: course.description || "",
      category_id: course.category_id
        ? String(course.category_id)
        : "",
      instructor_id: course.instructor_id
        ? String(course.instructor_id)
        : "",
      status: course.status || "draft",
    });

    setEditingId(course.id);
    setError("");
    setMessage("");
    setShowForm(true);
  };

  // Create or update a course
  const handleSubmit = async (event) => {
    event.preventDefault();

    try {
      setSaving(true);
      setError("");
      setMessage("");

      const body = {
        title: form.title.trim(),
        description: form.description.trim(),
        category_id: form.category_id
          ? Number(form.category_id)
          : null,
        instructor_id: form.instructor_id
          ? Number(form.instructor_id)
          : null,
        status: form.status,
      };

      const endpoint = editingId
        ? `/api/admin/courses/${editingId}`
        : "/api/admin/courses";

      const data = await apiRequest(endpoint, {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify(body),
      });

      setMessage(
        editingId
          ? "Course updated successfully."
          : "Course created successfully."
      );

      setShowForm(false);
      setForm(emptyForm);
      setEditingId(null);

      await fetchData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Create a new category
  const handleAddCategory = async () => {
    if (!newCategory.trim()) {
      setError("Please enter a category name.");
      return;
    }

    try {
      setAddingCategory(true);
      setError("");
      setMessage("");

      const data = await apiRequest(
        "/api/admin/course-categories",
        {
          method: "POST",
          body: JSON.stringify({
            name: newCategory.trim(),
            description: "",
          }),
        }
      );

      const createdCategory = data.category;

      if (createdCategory) {
        setCategories((previous) => [
          ...previous,
          createdCategory,
        ]);

        setForm((previous) => ({
          ...previous,
          category_id: String(createdCategory.id),
        }));
      } else {
        await fetchData();
      }

      setNewCategory("");
      setMessage("Category created successfully.");
    } catch (err) {
      setError(err.message);
    } finally {
      setAddingCategory(false);
    }
  };

  // Change course status
  const handleStatusChange = async (course, newStatus) => {
    try {
      setError("");
      setMessage("");

      await apiRequest(
        `/api/admin/courses/${course.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: newStatus }),
        }
      );

      setMessage(`Course status changed to ${newStatus}.`);
      await fetchData();
    } catch (err) {
      setError(err.message);
    }
  };

  // Delete a course
  const handleDelete = async (course) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${course.title}"?`
    );

    if (!confirmed) return;

    try {
      setError("");
      setMessage("");

      await apiRequest(`/api/admin/courses/${course.id}`, {
        method: "DELETE",
      });

      setMessage("Course deleted successfully.");
      await fetchData();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="admin-section course-management-section">

      <div className="course-heading">
        <div>
          <h2>All Courses</h2>
          <p className="section-description">
            Create, assign, update and manage courses across the platform.
          </p>
        </div>

        <button
          className="course-primary-btn"
          onClick={openAddForm}
        >
          + Add Course
        </button>
      </div>

      {error && <div className="course-alert error">{error}</div>}
      {message && (
        <div className="course-alert success">{message}</div>
      )}

      {/* ADD / EDIT COURSE FORM */}
      {showForm && (
        <div className="course-form-card">
          <div className="course-form-heading">
            <h3>{editingId ? "Edit Course" : "Create New Course"}</h3>

            <button
              type="button"
              className="course-close-btn"
              onClick={() => {
                setShowForm(false);
                setError("");
              }}
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="course-form-grid">

              <div className="course-field full-width">
                <label htmlFor="courseTitle">Course Title *</label>
                <input
                  id="courseTitle"
                  name="title"
                  value={form.title}
                  onChange={handleChange}
                  placeholder="Enter course title"
                  required
                />
              </div>

              <div className="course-field full-width">
                <label htmlFor="courseDescription">Description</label>
                <textarea
                  id="courseDescription"
                  name="description"
                  value={form.description}
                  onChange={handleChange}
                  placeholder="Describe this course"
                  rows="3"
                />
              </div>

              <div className="course-field">
                <label htmlFor="courseCategory">Category</label>
                <select
                  id="courseCategory"
                  name="category_id"
                  value={form.category_id}
                  onChange={handleChange}
                >
                  <option value="">No category</option>

                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="course-field">
                <label htmlFor="courseInstructor">
                  Assign Instructor
                </label>

                <select
                  id="courseInstructor"
                  name="instructor_id"
                  value={form.instructor_id}
                  onChange={handleChange}
                >
                  <option value="">Unassigned</option>

                  {instructors.map((instructor) => (
                    <option key={instructor.id} value={instructor.id}>
                      {instructor.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="course-field">
                <label htmlFor="courseStatus">Course Status</label>

                <select
                  id="courseStatus"
                  name="status"
                  value={form.status}
                  onChange={handleChange}
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

            </div>

            <div className="course-category-create">
              <label htmlFor="newCategory">Create a new category</label>

              <div className="course-category-input">
                <input
                  id="newCategory"
                  value={newCategory}
                  onChange={(event) =>
                    setNewCategory(event.target.value)
                  }
                  placeholder="Enter new category name"
                />

                <button
                  type="button"
                  className="course-secondary-btn"
                  onClick={handleAddCategory}
                  disabled={addingCategory}
                >
                  {addingCategory ? "Adding..." : "Add Category"}
                </button>
              </div>
            </div>

            <div className="course-form-actions">
              <button
                type="button"
                className="course-cancel-btn"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="course-primary-btn"
                disabled={saving}
              >
                {saving
                  ? "Saving..."
                  : editingId
                    ? "Update Course"
                    : "Create Course"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SEARCH AND FILTER */}
      <div className="course-filter-panel">

        <div className="course-search-field">
          <label htmlFor="courseSearch">Search courses</label>
          <input
            id="courseSearch"
            type="text"
            placeholder="Search by course title..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <div className="course-status-filter">
          <label htmlFor="courseStatusFilter">Status</label>

          <select
            id="courseStatusFilter"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="all">All Status</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </div>


      </div>

      {/* COURSE TABLE */}
      <div className="course-table-container">
        <table className="course-table">

          <thead>
            <tr>
              <th>ID</th>
              <th>Course Details</th>
              <th>Category</th>
              <th>Instructor</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan="6" className="course-table-message">
                  Loading courses...
                </td>
              </tr>
            ) : courses.length === 0 ? (
              <tr>
                <td colSpan="6" className="course-table-message">
                  No courses found.
                </td>
              </tr>
            ) : (
              courses.map((course) => (
                <tr key={course.id}>

                  <td>{course.id}</td>

                  <td>
                    <div className="course-details-cell">
                      <strong>{course.title}</strong>
                      <span>
                        {course.description || "No description"}
                      </span>
                    </div>
                  </td>

                  <td>{course.category_name || "—"}</td>

                  <td>{course.instructor_name || "Unassigned"}</td>

                  <td>
                    <span
                      className={`course-status-badge ${course.status}`}
                    >
                      {course.status}
                    </span>
                  </td>

                  <td>
                    <div className="course-action-buttons">

                      <button
                        className="course-edit-btn"
                        onClick={() => handleEdit(course)}
                      >
                        Edit
                      </button>

                      {course.status === "draft" && (
                        <button
                          className="course-publish-btn"
                          onClick={() =>
                            handleStatusChange(course, "published")
                          }
                        >
                          Publish
                        </button>
                      )}

                      {course.status === "published" && (
                        <button
                          className="course-archive-btn"
                          onClick={() =>
                            handleStatusChange(course, "archived")
                          }
                        >
                          Archive
                        </button>
                      )}

                      {course.status === "archived" && (
                        <button
                          className="course-publish-btn"
                          onClick={() =>
                            handleStatusChange(course, "published")
                          }
                        >
                          Republish
                        </button>
                      )}

                      <button
                        className="course-delete-btn"
                        onClick={() => handleDelete(course)}
                      >
                        Delete
                      </button>

                    </div>
                  </td>

                </tr>
              ))
            )}
          </tbody>

        </table>
      </div>

      <div className="course-table-footer">
        Displaying {courses.length} course(s)
      </div>

    </section>
  );
}

export default CourseManagement;
