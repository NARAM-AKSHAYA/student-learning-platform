import { API_BASE_URL } from "../config";

import { useCallback, useEffect, useState } from "react";
import "./StudentNotifications.css";

const API_URL = API_BASE_URL;

function StudentNotifications() {
    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [filter, setFilter] = useState("all");
    const [actionLoading, setActionLoading] = useState(false);

    const getHeaders = () => ({
        Authorization: `Bearer ${localStorage.getItem("token")}`,
        "Content-Type": "application/json"
    });

    const fetchNotifications = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const response = await fetch(
                `${API_URL}/student/notifications`,
                { headers: getHeaders() }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Unable to load notifications."
                );
            }

            setNotifications(data.notifications || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchNotifications();
    }, [fetchNotifications]);

    const markAsRead = async (id) => {
        try {
            setActionLoading(true);

            const response = await fetch(
                `${API_URL}/student/notifications/${id}/read`,
                {
                    method: "PUT",
                    headers: getHeaders()
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to update notification.");
            }

            setNotifications(previous =>
                previous.map(item =>
                    item.id === id
                        ? { ...item, is_read: true }
                        : item
                )
            );
        } catch (err) {
            setError(err.message);
        } finally {
            setActionLoading(false);
        }
    };

    const markAllAsRead = async () => {
        try {
            setActionLoading(true);

            const response = await fetch(
                `${API_URL}/student/notifications/read-all`,
                {
                    method: "PUT",
                    headers: getHeaders()
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to update notifications.");
            }

            setNotifications(previous =>
                previous.map(item => ({ ...item, is_read: true }))
            );
        } catch (err) {
            setError(err.message);
        } finally {
            setActionLoading(false);
        }
    };

    const deleteNotification = async (id) => {
        if (!window.confirm("Delete this notification?")) return;

        try {
            setActionLoading(true);

            const response = await fetch(
                `${API_URL}/student/notifications/${id}`,
                {
                    method: "DELETE",
                    headers: getHeaders()
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to delete notification.");
            }

            setNotifications(previous =>
                previous.filter(item => item.id !== id)
            );
        } catch (err) {
            setError(err.message);
        } finally {
            setActionLoading(false);
        }
    };

    const unreadCount = notifications.filter(
        item => !item.is_read
    ).length;

    const visibleNotifications = notifications.filter(item => {
        if (filter === "unread") return !item.is_read;
        if (filter === "read") return item.is_read;
        return true;
    });

    const formatDate = (date) => {
        if (!date) return "";

        return new Date(date).toLocaleString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    };

    const getIcon = (type) => {
        const icons = {
            assessment: "✎",
            result: "▥",
            course: "▤",
            enrollment: "✓",
            general: "♧",
            announcement: "◉"
        };

        return icons[type?.toLowerCase()] || "♧";
    };

    return (
        <div className="student-notifications">

            <div className="student-notifications-header">
                <div>
                    <h2>Notifications</h2>
                    <p>
                        Stay updated with your courses, assessments
                        and learning activities.
                    </p>
                </div>

                <button
                    className="student-notification-refresh"
                    onClick={fetchNotifications}
                    disabled={loading || actionLoading}
                >
                    ↻ Refresh
                </button>
            </div>

            <div className="student-notification-stats">
                <div className="student-notification-stat">
                    <span>Total Notifications</span>
                    <strong>{notifications.length}</strong>
                </div>

                <div className="student-notification-stat">
                    <span>Unread Notifications</span>
                    <strong>{unreadCount}</strong>
                </div>

                <div className="student-notification-stat">
                    <span>Read Notifications</span>
                    <strong>{notifications.length - unreadCount}</strong>
                </div>
            </div>

            <div className="student-notification-panel">

                <div className="student-notification-toolbar">
                    <div className="student-notification-filters">
                        {["all", "unread", "read"].map(item => (
                            <button
                                key={item}
                                className={
                                    filter === item
                                        ? "active"
                                        : ""
                                }
                                onClick={() => setFilter(item)}
                            >
                                {item.charAt(0).toUpperCase() + item.slice(1)}
                            </button>
                        ))}
                    </div>

                    <button
                        className="student-mark-all-button"
                        onClick={markAllAsRead}
                        disabled={unreadCount === 0 || actionLoading}
                    >
                        ✓ Mark all as read
                    </button>
                </div>

                {error && (
                    <div className="student-notification-error">
                        {error}
                    </div>
                )}

                {loading ? (
                    <div className="student-notification-empty">
                        Loading notifications...
                    </div>
                ) : visibleNotifications.length === 0 ? (
                    <div className="student-notification-empty">
                        <div className="student-notification-empty-icon">
                            ♧
                        </div>

                        <h3>
                            {filter === "unread"
                                ? "No unread notifications"
                                : filter === "read"
                                    ? "No read notifications"
                                    : "No notifications yet"}
                        </h3>

                        <p>
                            Notifications about your learning activities
                            will appear here.
                        </p>
                    </div>
                ) : (
                    <div className="student-notification-list">
                        {visibleNotifications.map(item => (
                            <div
                                className={`student-notification-item ${
                                    item.is_read ? "read" : "unread"
                                }`}
                                key={item.id}
                            >
                                <div className="student-notification-icon">
                                    {getIcon(item.notification_type)}
                                </div>

                                <div className="student-notification-content">
                                    <div className="student-notification-title">
                                        <h3>{item.title}</h3>

                                        {!item.is_read && (
                                            <span className="student-unread-dot">
                                                New
                                            </span>
                                        )}
                                    </div>

                                    <p>{item.message}</p>

                                    <span className="student-notification-date">
                                        {formatDate(item.created_at)}
                                    </span>
                                </div>

                                <div className="student-notification-actions">
                                    {!item.is_read && (
                                        <button
                                            onClick={() => markAsRead(item.id)}
                                            disabled={actionLoading}
                                        >
                                            Mark read
                                        </button>
                                    )}

                                    <button
                                        className="student-notification-delete"
                                        onClick={() => deleteNotification(item.id)}
                                        disabled={actionLoading}
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

export default StudentNotifications;
