import { API_ORIGIN } from "../config";

import { useEffect, useState } from "react";
import "./AdminSettings.css";

const API_URL = API_ORIGIN;

const DEFAULT_SETTINGS = {
    appearance_preferences: {
        theme: "light"
    },
    platform_preferences: {
        platform_name: "Student Learning Platform",
        platform_description: "An online learning management platform",
        timezone: "Asia/Kolkata"
    }
};

function AdminSettings({ user, onAppearanceChange }) {
    const [activeTab, setActiveTab] = useState("profile");

    const [profile, setProfile] = useState({
        full_name: user?.full_name || "",
        email: user?.email || "",
        role: user?.role || "admin"
    });

    const [profileImage, setProfileImage] = useState("");
    const [imageUploading, setImageUploading] = useState(false);
    const [profileSaving, setProfileSaving] = useState(false);

    const [settings, setSettings] = useState(DEFAULT_SETTINGS);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPasswords, setShowPasswords] = useState(false);
    const [passwordSaving, setPasswordSaving] = useState(false);

    const getHeaders = () => ({
        Authorization: `Bearer ${localStorage.getItem("token")}`
    });

    const tabs = [
        { id: "profile", label: "Profile Settings", icon: "👤" },
        { id: "security", label: "Account & Security", icon: "🔒" },
        { id: "appearance", label: "Appearance", icon: "🎨" },
        { id: "platform", label: "Platform Settings", icon: "⚙️" }
    ];

    const showMessage = (text) => {
        setMessage(text);
        setError("");
    };

    const showError = (text) => {
        setError(text);
        setMessage("");
    };

    const normalizeSettings = (data) => ({
        appearance_preferences: {
            ...DEFAULT_SETTINGS.appearance_preferences,
            ...(data?.appearance_preferences || {})
        },
        platform_preferences: {
            ...DEFAULT_SETTINGS.platform_preferences,
            ...(data?.platform_preferences || {})
        }
    });

    // LOAD ADMIN PROFILE AND SETTINGS
    useEffect(() => {
        let isMounted = true;

        const loadSettings = async () => {
            try {
                setLoading(true);
                setError("");

                const [profileResponse, settingsResponse] =
                    await Promise.all([
                        fetch(`${API_URL}/api/users/profile`, {
                            headers: getHeaders()
                        }),
                        fetch(`${API_URL}/api/admin/settings`, {
                            headers: getHeaders()
                        })
                    ]);

                const profileData = await profileResponse.json();
                const settingsData = await settingsResponse.json();

                if (!profileResponse.ok || !profileData.success) {
                    throw new Error(
                        profileData.message || "Unable to load profile."
                    );
                }

                if (!settingsResponse.ok || !settingsData.success) {
                    throw new Error(
                        settingsData.message ||
                        "Unable to load admin settings."
                    );
                }

                if (!isMounted) return;

                setProfile({
                    full_name: profileData.user.full_name || "",
                    email: profileData.user.email || "",
                    role: profileData.user.role || "admin"
                });

                setProfileImage(
                    profileData.user.profile_image
                        ? `${API_URL}${profileData.user.profile_image}`
                        : ""
                );

                const normalized = normalizeSettings(
                    settingsData.settings
                );

                setSettings(normalized);

                onAppearanceChange?.(
                    normalized.appearance_preferences
                );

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

        if (localStorage.getItem("token")) {
            loadSettings();
        } else {
            showError("Please log in again.");
            setLoading(false);
        }

        return () => {
            isMounted = false;
        };
    }, [onAppearanceChange]);

    // UPDATE A SETTING
    const updatePreference = (section, key, value) => {
        setSettings((previous) => ({
            ...previous,
            [section]: {
                ...previous[section],
                [key]: value
            }
        }));
    };

    // CHANGE THEME IMMEDIATELY
    const handleThemeChange = (e) => {
        const selectedTheme = e.target.value;

        updatePreference(
            "appearance_preferences",
            "theme",
            selectedTheme
        );

        onAppearanceChange?.({
            theme: selectedTheme
        });

        localStorage.setItem("adminTheme", selectedTheme);

        setMessage("");
        setError("");
    };

    // SAVE ADMIN SETTINGS
    const saveSettings = async () => {
        try {
            setSaving(true);
            setMessage("");
            setError("");

            const response = await fetch(
                `${API_URL}/api/admin/settings`,
                {
                    method: "PUT",
                    headers: {
                        ...getHeaders(),
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(settings)
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to save settings."
                );
            }

            if (data.settings) {
                const normalized = normalizeSettings(data.settings);

                setSettings(normalized);

                onAppearanceChange?.(
                    normalized.appearance_preferences
                );

                localStorage.setItem(
                    "adminTheme",
                    normalized.appearance_preferences.theme
                );
            }

            showMessage(
                data.message || "Settings saved successfully."
            );

        } catch (err) {
            showError(err.message);
        } finally {
            setSaving(false);
        }
    };

    // UPDATE ADMIN PROFILE
    const handleProfileUpdate = async (e) => {
        e.preventDefault();

        const fullName = profile.full_name.trim();
        const email = profile.email.trim();

        if (!fullName || !email) {
            showError(
                "Full name and email address are required."
            );
            return;
        }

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
                        full_name: fullName,
                        email: email
                    })
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to update profile."
                );
            }

            setProfile((previous) => ({
                ...previous,
                full_name: data.user?.full_name || fullName,
                email: data.user?.email || email
            }));

            showMessage(
                data.message || "Profile updated successfully."
            );

        } catch (err) {
            showError(err.message);
        } finally {
            setProfileSaving(false);
        }
    };

    // UPLOAD PROFILE IMAGE
    const handleProfileImageUpload = (e) => {
        const file = e.target.files?.[0];

        if (!file) return;

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!allowedTypes.includes(file.type)) {
            showError(
                "Please select a JPG, PNG, or WEBP image."
            );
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
                setError("");
                setMessage("");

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
                        data.message ||
                        "Unable to upload profile image."
                    );
                }

                const imagePath =
                    data.user?.profile_image ||
                    data.profile_image;

                if (!imagePath) {
                    throw new Error(
                        "Image uploaded, but no image path was returned."
                    );
                }

                setProfileImage(
                    `${API_URL}${imagePath}?t=${Date.now()}`
                );

                showMessage(
                    data.message ||
                    "Profile image uploaded successfully."
                );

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

    // CHANGE PASSWORD
    const handlePasswordChange = async (e) => {
        e.preventDefault();

        if (!currentPassword) {
            showError("Please enter your current password.");
            return;
        }

        if (newPassword.length < 8) {
            showError(
                "New password must contain at least 8 characters."
            );
            return;
        }

        if (newPassword !== confirmPassword) {
            showError(
                "New password and confirmation do not match."
            );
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

            showMessage(
                data.message || "Password changed successfully."
            );

        } catch (err) {
            showError(err.message);
        } finally {
            setPasswordSaving(false);
        }
    };

    // PASSWORD STRENGTH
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
            <div className="admin-settings-loading">
                Loading administrator settings...
            </div>
        );
    }

    return (
        <div className="admin-settings">

            <div className="is-heading">
                <div>
                    <h1>Account Settings</h1>
                    <p>
                        Manage your administrator profile, security
                        and platform preferences.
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

                {/* SETTINGS TABS */}
                <aside className="is-tabs">
                    {tabs.map((tab) => (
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

                {/* SETTINGS CONTENT */}
                <div className="is-panel">

                    {/* PROFILE SETTINGS */}
                    {activeTab === "profile" && (
                        <section>
                            <div className="is-section-heading">
                                <h2>Profile Settings</h2>
                                <p>
                                    Manage your administrator profile
                                    information and profile picture.
                                </p>
                            </div>

                            <div className="is-profile-photo">
                                <div className="is-profile-avatar">
                                    {profileImage ? (
                                        <img
                                            src={profileImage}
                                            alt="Administrator profile"
                                            className="is-profile-image"
                                        />
                                    ) : (
                                        profile.full_name
                                            ?.charAt(0)
                                            .toUpperCase() || "A"
                                    )}
                                </div>

                                <div>
                                    <strong>{profile.full_name}</strong>
                                    <p>Administrator account</p>

                                    <label className="is-button is-primary">
                                        {imageUploading
                                            ? "Uploading..."
                                            : "Change Profile Picture"}

                                        <input
                                            type="file"
                                            accept="image/png,image/jpeg,image/webp"
                                            onChange={handleProfileImageUpload}
                                            disabled={imageUploading}
                                            style={{ display: "none" }}
                                        />
                                    </label>

                                    <p className="is-note">
                                        JPG, PNG or WEBP.
                                        Maximum size: 2 MB.
                                    </p>
                                </div>
                            </div>

                            <form onSubmit={handleProfileUpdate}>
                                <div className="is-form-grid">

                                    <label className="is-field">
                                        Full Name
                                        <input
                                            type="text"
                                            value={profile.full_name}
                                            onChange={(e) =>
                                                setProfile((previous) => ({
                                                    ...previous,
                                                    full_name: e.target.value
                                                }))
                                            }
                                            placeholder="Enter your full name"
                                            maxLength={100}
                                            required
                                        />
                                    </label>

                                    <label className="is-field">
                                        Email Address
                                        <input
                                            type="email"
                                            value={profile.email}
                                            onChange={(e) =>
                                                setProfile((previous) => ({
                                                    ...previous,
                                                    email: e.target.value
                                                }))
                                            }
                                            placeholder="Enter your email address"
                                            required
                                        />
                                    </label>

                                    <label className="is-field">
                                        Account Role
                                        <input
                                            type="text"
                                            value={profile.role}
                                            disabled
                                        />
                                    </label>

                                </div>

                                <button
                                    type="submit"
                                    className="is-button is-primary"
                                    disabled={profileSaving}
                                >
                                    {profileSaving
                                        ? "Saving Changes..."
                                        : "Save Profile Changes"}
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
                                    Protect your administrator account
                                    and manage your password.
                                </p>
                            </div>

                            <div className="is-info-card">
                                <div>
                                    <span>Account Role</span>
                                    <strong>{profile.role}</strong>
                                </div>

                                <div>
                                    <span>Account Email</span>
                                    <strong>{profile.email}</strong>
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
                                        type={
                                            showPasswords
                                                ? "text"
                                                : "password"
                                        }
                                        value={currentPassword}
                                        onChange={(e) =>
                                            setCurrentPassword(e.target.value)
                                        }
                                        autoComplete="current-password"
                                        required
                                    />
                                </label>

                                <label className="is-field">
                                    New Password
                                    <input
                                        type={
                                            showPasswords
                                                ? "text"
                                                : "password"
                                        }
                                        value={newPassword}
                                        onChange={(e) =>
                                            setNewPassword(e.target.value)
                                        }
                                        minLength={8}
                                        autoComplete="new-password"
                                        required
                                    />
                                </label>

                                {newPassword && (
                                    <p
                                        className={`is-password-strength ${passwordStrength.toLowerCase()}`}
                                    >
                                        Password strength: {passwordStrength}
                                    </p>
                                )}

                                <label className="is-field">
                                    Confirm New Password
                                    <input
                                        type={
                                            showPasswords
                                                ? "text"
                                                : "password"
                                        }
                                        value={confirmPassword}
                                        onChange={(e) =>
                                            setConfirmPassword(e.target.value)
                                        }
                                        autoComplete="new-password"
                                        required
                                    />
                                </label>

                                <label className="is-check-row">
                                    <input
                                        type="checkbox"
                                        checked={showPasswords}
                                        onChange={(e) =>
                                            setShowPasswords(e.target.checked)
                                        }
                                    />
                                    Show passwords
                                </label>

                                <button
                                    type="submit"
                                    className="is-button is-primary"
                                    disabled={passwordSaving}
                                >
                                    {passwordSaving
                                        ? "Updating..."
                                        : "Change Password"}
                                </button>
                            </form>
                        </section>
                    )}

                    {/* APPEARANCE */}
                    {activeTab === "appearance" && (
                        <section>
                            <div className="is-section-heading">
                                <h2>Appearance Settings</h2>
                                <p>
                                    Customize your administrator workspace.
                                </p>
                            </div>

                            <div className="is-preference-row">
                                <div>
                                    <strong>Dashboard Theme</strong>
                                    <p>
                                        Choose your preferred interface theme.
                                    </p>
                                </div>

                                <select
                                    value={
                                        settings.appearance_preferences.theme
                                    }
                                    onChange={handleThemeChange}
                                >
                                    <option value="light">Light</option>
                                    <option value="dark">Dark</option>
                                </select>
                            </div>

                            <p className="is-note">
                                Your selected theme is applied immediately.
                                Save your settings to keep this preference
                                in your account.
                            </p>

                            <button
                                type="button"
                                className="is-button is-primary"
                                onClick={saveSettings}
                                disabled={saving}
                            >
                                {saving
                                    ? "Saving..."
                                    : "Save Appearance Settings"}
                            </button>
                        </section>
                    )}

                    {/* PLATFORM SETTINGS */}
                    {activeTab === "platform" && (
                        <section>
                            <div className="is-section-heading">
                                <h2>Platform Settings</h2>
                                <p>
                                    Manage the general information
                                    displayed for your platform.
                                </p>
                            </div>

                            <label className="is-field">
                                Platform Name
                                <input
                                    type="text"
                                    maxLength={100}
                                    value={
                                        settings.platform_preferences.platform_name
                                    }
                                    onChange={(e) =>
                                        updatePreference(
                                            "platform_preferences",
                                            "platform_name",
                                            e.target.value
                                        )
                                    }
                                    required
                                />
                            </label>

                            <label className="is-field">
                                Platform Description
                                <textarea
                                    rows={4}
                                    maxLength={500}
                                    value={
                                        settings.platform_preferences.platform_description
                                    }
                                    onChange={(e) =>
                                        updatePreference(
                                            "platform_preferences",
                                            "platform_description",
                                            e.target.value
                                        )
                                    }
                                    required
                                />
                            </label>

                            <label className="is-field">
                                Platform Timezone
                                <select
                                    value={
                                        settings.platform_preferences.timezone
                                    }
                                    onChange={(e) =>
                                        updatePreference(
                                            "platform_preferences",
                                            "timezone",
                                            e.target.value
                                        )
                                    }
                                >
                                    <option value="Asia/Kolkata">
                                        India Standard Time (Asia/Kolkata)
                                    </option>
                                    <option value="UTC">
                                        Coordinated Universal Time (UTC)
                                    </option>
                                    <option value="Asia/Dubai">
                                        Gulf Standard Time (Asia/Dubai)
                                    </option>
                                    <option value="Europe/London">
                                        United Kingdom (Europe/London)
                                    </option>
                                    <option value="America/New_York">
                                        Eastern Time (America/New_York)
                                    </option>
                                </select>
                            </label>

                            <button
                                type="button"
                                className="is-button is-primary"
                                onClick={saveSettings}
                                disabled={saving}
                            >
                                {saving
                                    ? "Saving..."
                                    : "Save Platform Settings"}
                            </button>
                        </section>
                    )}

                </div>
            </div>
        </div>
    );
}

export default AdminSettings;
