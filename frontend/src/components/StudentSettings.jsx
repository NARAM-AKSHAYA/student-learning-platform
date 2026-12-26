import { API_ORIGIN } from "../config";

import { useEffect, useRef, useState } from "react";
import "./StudentSettings.css";

const API_URL = API_ORIGIN;

function StudentSettings({ user, onLogout, onAppearanceChange }) {
    const [activeTab, setActiveTab] = useState("profile");

    const [profile, setProfile] = useState({
        full_name: user?.full_name || "",
        email: user?.email || "",
        role: "student",
        roll_number: "",
        profile_image: null
    });

    const [theme, setTheme] = useState(
        localStorage.getItem("studentTheme") || "light"
    );

    const [loading, setLoading] = useState(true);
    const [profileSaving, setProfileSaving] = useState(false);
    const [imageUploading, setImageUploading] = useState(false);
    const [passwordSaving, setPasswordSaving] = useState(false);
    const [preferencesSaving, setPreferencesSaving] = useState(false);

    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPasswords, setShowPasswords] = useState(false);

    const imageInputRef = useRef(null);

    const getHeaders = () => ({
        Authorization: `Bearer ${localStorage.getItem("token")}`
    });

    const tabs = [
        { id: "profile", label: "Profile Settings", icon: "👤" },
        { id: "security", label: "Account & Security", icon: "🔒" },
        { id: "appearance", label: "Appearance", icon: "🎨" }
    ];

    const showMessage = (text) => {
        setMessage(text);
        setError("");
    };

    const showError = (text) => {
        setError(text);
        setMessage("");
    };

    // LOAD PROFILE AND APPEARANCE SETTINGS
    useEffect(() => {
        let isMounted = true;

        const loadSettings = async () => {
            try {
                setLoading(true);
                setError("");

                const headers = getHeaders();

                const [profileResponse, settingsResponse] =
                    await Promise.all([
                        fetch(`${API_URL}/api/users/profile`, {
                            headers
                        }),
                        fetch(`${API_URL}/api/student/settings`, {
                            headers
                        })
                    ]);

                const profileData = await profileResponse.json();
                const settingsData = await settingsResponse.json();

                if (!profileResponse.ok || !profileData.success) {
                    throw new Error(
                        profileData.message || "Unable to load student profile."
                    );
                }

                if (!settingsResponse.ok) {
                    throw new Error(
                        settingsData.message || "Unable to load student preferences."
                    );
                }

                if (!isMounted) return;

                setProfile({
                    full_name: profileData.user.full_name || "",
                    email: profileData.user.email || "",
                    role: profileData.user.role || "student",
                    roll_number: profileData.user.roll_number || "",
                    profile_image: profileData.user.profile_image || null
                });

                const savedTheme =
                    settingsData.appearance_preferences?.theme || "light";

                setTheme(savedTheme);
                localStorage.setItem("studentTheme", savedTheme);

                onAppearanceChange?.({ theme: savedTheme });

            } catch (err) {
                if (isMounted) {
                    showError(err.message);
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        loadSettings();

        return () => {
            isMounted = false;
        };
    }, []);

    // SAVE APPEARANCE PREFERENCES
    const saveAppearance = async () => {
        try {
            setPreferencesSaving(true);
            setMessage("");
            setError("");

            const response = await fetch(
                `${API_URL}/api/student/settings`,
                {
                    method: "PUT",
                    headers: {
                        ...getHeaders(),
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        appearance_preferences: {
                            theme
                        }
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Unable to save appearance settings."
                );
            }

            localStorage.setItem("studentTheme", theme);
            onAppearanceChange?.({ theme });

            showMessage("Appearance preferences saved successfully.");

        } catch (err) {
            showError(err.message);
        } finally {
            setPreferencesSaving(false);
        }
    };

    // SAVE PROFILE
    const handleProfileSave = async (e) => {
        e.preventDefault();

        try {
            setProfileSaving(true);
            setMessage("");
            setError("");

            const response = await fetch(
                `${API_URL}/api/users/profile`,
                {
                    method: "PATCH",
                    headers: {
                        ...getHeaders(),
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        full_name: profile.full_name.trim(),
                        email: profile.email.trim()
                    })
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to update profile."
                );
            }

            setProfile(previous => ({
                ...previous,
                ...data.user
            }));

            const storedUser = JSON.parse(
                localStorage.getItem("user") || "{}"
            );

            localStorage.setItem(
                "user",
                JSON.stringify({
                    ...storedUser,
                    full_name: data.user.full_name,
                    email: data.user.email
                })
            );

            showMessage("Profile updated successfully.");

        } catch (err) {
            showError(err.message);
        } finally {
            setProfileSaving(false);
        }
    };

    // UPLOAD PROFILE IMAGE
    const handleImageUpload = (e) => {
        const file = e.target.files?.[0];

        if (!file) return;

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!allowedTypes.includes(file.type)) {
            showError("Please select a JPG, PNG or WebP image.");
            e.target.value = "";
            return;
        }

        if (file.size > 2 * 1024 * 1024) {
            showError("Image size must not exceed 2 MB.");
            e.target.value = "";
            return;
        }

        const reader = new FileReader();

        reader.onload = async () => {
            try {
                setImageUploading(true);
                setMessage("");
                setError("");

                const response = await fetch(
                    `${API_URL}/api/users/profile-image`,
                    {
                        method: "POST",
                        headers: {
                            ...getHeaders(),
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            image: reader.result
                        })
                    }
                );

                const data = await response.json();

                if (!response.ok || !data.success) {
                    throw new Error(
                        data.message || "Image upload failed."
                    );
                }

                setProfile(previous => ({
                    ...previous,
                    profile_image: data.user.profile_image
                }));

                showMessage("Profile picture updated successfully.");

            } catch (err) {
                showError(err.message);
            } finally {
                setImageUploading(false);
                e.target.value = "";
            }
        };

        reader.onerror = () => {
            showError("Unable to read the selected image.");
            setImageUploading(false);
            e.target.value = "";
        };

        reader.readAsDataURL(file);
    };

    // REMOVE PROFILE IMAGE
    const handleRemoveImage = async () => {
        if (!profile.profile_image || imageUploading) return;

        try {
            setImageUploading(true);
            setMessage("");
            setError("");

            const response = await fetch(
                `${API_URL}/api/users/profile-image`,
                {
                    method: "DELETE",
                    headers: getHeaders()
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to remove image."
                );
            }

            setProfile(previous => ({
                ...previous,
                profile_image: null
            }));

            showMessage("Profile picture removed successfully.");

        } catch (err) {
            showError(err.message);
        } finally {
            setImageUploading(false);
        }
    };

    // CHANGE PASSWORD
    const handlePasswordChange = async (e) => {
        e.preventDefault();

        if (newPassword.length < 8) {
            showError("New password must contain at least 8 characters.");
            return;
        }

        if (newPassword !== confirmPassword) {
            showError("New password and confirmation do not match.");
            return;
        }

        try {
            setPasswordSaving(true);
            setMessage("");
            setError("");

            const response = await fetch(
                `${API_URL}/api/auth/change-password`,
                {
                    method: "PATCH",
                    headers: {
                        ...getHeaders(),
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        current_password: currentPassword,
                        new_password: newPassword,
                        confirm_password: confirmPassword
                    })
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to change password."
                );
            }

            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");

            showMessage("Password changed successfully.");

        } catch (err) {
            showError(err.message);
        } finally {
            setPasswordSaving(false);
        }
    };

    const profileImageUrl = profile.profile_image
        ? `${API_URL}${profile.profile_image}`
        : null;

    const passwordStrength = (() => {
        if (!newPassword) return "";

        if (newPassword.length < 8) return "Weak";

        if (
            newPassword.length >= 12 &&
            /[A-Z]/.test(newPassword) &&
            /[a-z]/.test(newPassword) &&
            /[0-9]/.test(newPassword) &&
            /[^A-Za-z0-9]/.test(newPassword)
        ) {
            return "Strong";
        }

        return "Moderate";
    })();

    if (loading) {
        return (
            <div className="student-settings-loading">
                Loading student settings...
            </div>
        );
    }

    return (
        <div className="student-settings">

            <div className="is-heading">
                <div>
                    <h1>Account Settings</h1>
                    <p>
                        Manage your profile, security and appearance preferences.
                    </p>
                </div>
            </div>

            {(message || error) && (
                <div
                    className={
                        error
                            ? "is-alert is-error"
                            : "is-alert is-success"
                    }
                    role="status"
                >
                    {error || message}
                </div>
            )}

            <div className="is-layout">

                <aside className="is-tabs">
                    {tabs.map(tab => (
                        <button
                            key={tab.id}
                            type="button"
                            className={
                                activeTab === tab.id
                                    ? "is-tab active"
                                    : "is-tab"
                            }
                            onClick={() => {
                                setActiveTab(tab.id);
                                setMessage("");
                                setError("");
                            }}
                        >
                            <span>{tab.icon}</span>
                            {tab.label}
                        </button>
                    ))}
                </aside>

                <div className="is-panel">

                    {/* PROFILE SETTINGS */}
                    {activeTab === "profile" && (
                        <section>
                            <div className="is-section-heading">
                                <h2>Profile Settings</h2>
                                <p>
                                    Manage your personal and student account information.
                                </p>
                            </div>

                            <div className="is-profile-photo">
                                <div className="is-profile-avatar">
                                    {profileImageUrl ? (
                                        <img
                                            src={profileImageUrl}
                                            alt="Student profile"
                                        />
                                    ) : (
                                        profile.full_name?.charAt(0).toUpperCase() || "S"
                                    )}
                                </div>

                                <div>
                                    <strong>{profile.full_name}</strong>
                                    <p>JPG, PNG or WebP. Maximum size: 2 MB.</p>

                                    <div className="is-photo-actions">
                                        <button
                                            type="button"
                                            className="is-button is-primary"
                                            onClick={() => imageInputRef.current?.click()}
                                            disabled={imageUploading}
                                        >
                                            {imageUploading ? "Uploading..." : "Upload Photo"}
                                        </button>

                                        {profile.profile_image && (
                                            <button
                                                type="button"
                                                className="is-button is-danger-outline"
                                                onClick={handleRemoveImage}
                                                disabled={imageUploading}
                                            >
                                                Remove
                                            </button>
                                        )}
                                    </div>

                                    <input
                                        ref={imageInputRef}
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp"
                                        hidden
                                        onChange={handleImageUpload}
                                    />
                                </div>
                            </div>

                            <form onSubmit={handleProfileSave}>
                                <div className="is-form-grid">

                                    <label className="is-field">
                                        Full Name
                                        <input
                                            type="text"
                                            value={profile.full_name}
                                            maxLength={100}
                                            onChange={e =>
                                                setProfile(previous => ({
                                                    ...previous,
                                                    full_name: e.target.value
                                                }))
                                            }
                                            required
                                        />
                                    </label>

                                    <label className="is-field">
                                        Email Address
                                        <input
                                            type="email"
                                            value={profile.email}
                                            onChange={e =>
                                                setProfile(previous => ({
                                                    ...previous,
                                                    email: e.target.value
                                                }))
                                            }
                                            required
                                        />
                                    </label>

                                    <label className="is-field">
                                        Account Role
                                        <input value="Student" disabled />
                                    </label>

                                    <label className="is-field">
                                        Roll Number
                                        <input
                                            value={profile.roll_number || "Not available"}
                                            disabled
                                        />
                                    </label>

                                </div>

                                <button
                                    type="submit"
                                    className="is-button is-primary"
                                    disabled={profileSaving}
                                >
                                    {profileSaving ? "Saving..." : "Save Profile"}
                                </button>
                            </form>
                        </section>
                    )}

                    {/* ACCOUNT AND SECURITY */}
                    {activeTab === "security" && (
                        <section>
                            <div className="is-section-heading">
                                <h2>Account & Security</h2>
                                <p>
                                    Protect your student account and manage your password.
                                </p>
                            </div>

                            <div className="is-info-card">
                                <div>
                                    <span>Account Role</span>
                                    <strong>Student</strong>
                                </div>

                                <div>
                                    <span>Account Email</span>
                                    <strong>{profile.email}</strong>
                                </div>

                                <div>
                                    <span>Account Status</span>
                                    <strong>Active</strong>
                                </div>

                                <div>
                                    <span>Authentication</span>
                                    <strong>JWT session</strong>
                                </div>
                            </div>

                            <form onSubmit={handlePasswordChange}>
                                <h3>Change Password</h3>

                                <label className="is-field">
                                    Current Password
                                    <input
                                        type={showPasswords ? "text" : "password"}
                                        value={currentPassword}
                                        onChange={e => setCurrentPassword(e.target.value)}
                                        required
                                    />
                                </label>

                                <label className="is-field">
                                    New Password
                                    <input
                                        type={showPasswords ? "text" : "password"}
                                        value={newPassword}
                                        onChange={e => setNewPassword(e.target.value)}
                                        minLength={8}
                                        required
                                    />
                                </label>

                                {newPassword && (
                                    <p className={`is-password-strength ${passwordStrength.toLowerCase()}`}>
                                        Password strength: {passwordStrength}
                                    </p>
                                )}

                                <label className="is-field">
                                    Confirm New Password
                                    <input
                                        type={showPasswords ? "text" : "password"}
                                        value={confirmPassword}
                                        onChange={e => setConfirmPassword(e.target.value)}
                                        required
                                    />
                                </label>

                                <label className="is-check-row">
                                    <input
                                        type="checkbox"
                                        checked={showPasswords}
                                        onChange={e => setShowPasswords(e.target.checked)}
                                    />
                                    Show passwords
                                </label>

                                <button
                                    type="submit"
                                    className="is-button is-primary"
                                    disabled={passwordSaving}
                                >
                                    {passwordSaving ? "Updating..." : "Change Password"}
                                </button>
                            </form>

                            {onLogout && (
                                <div className="is-logout-card">
                                    <div>
                                        <h3>Logout</h3>
                                        <p>End your current session on this device.</p>
                                    </div>

                                    <button
                                        type="button"
                                        className="is-button is-danger"
                                        onClick={onLogout}
                                    >
                                        Logout
                                    </button>
                                </div>
                            )}
                        </section>
                    )}

                    {/* APPEARANCE */}
                    {activeTab === "appearance" && (
                        <section>
                            <div className="is-section-heading">
                                <h2>Appearance Settings</h2>
                                <p>
                                    Customize the appearance of your student workspace.
                                </p>
                            </div>

                            <div className="is-preference-row">
                                <div>
                                    <strong>Theme</strong>
                                    <p>
                                        Choose your preferred interface theme.
                                    </p>
                                </div>

                                <select
                                    value={theme}
                                    onChange={e => setTheme(e.target.value)}
                                >
                                    <option value="light">Light</option>
                                    <option value="dark">Dark</option>
                                </select>
                            </div>

                            <button
                                type="button"
                                className="is-button is-primary"
                                onClick={saveAppearance}
                                disabled={preferencesSaving}
                            >
                                {preferencesSaving ? "Saving..." : "Save Appearance Settings"}
                            </button>

                            <p className="is-note">
                                Your appearance preference is saved to your student account.
                            </p>
                        </section>
                    )}

                </div>
            </div>
        </div>
    );
}

export default StudentSettings;
