import { API_BASE_URL } from "./config";

import AdminDashboard from "./components/AdminDashboard";
import InstructorDashboard from "./components/InstructorDashboard";
import StudentDashboard from "./components/StudentDashboard";
import { useEffect, useState } from "react";
import "./App.css";

import {
  getUserProfile,
  logoutUser
} from "./services/authService";

const API_URL = API_BASE_URL;

function App() {
  const [isLogin, setIsLogin] = useState(true);
  const [role, setRole] = useState("student");

  const [profileLoading, setProfileLoading] = useState(true);
  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    password: "",
    roll_number: ""
  });

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem("user");
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  });

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // VERIFY EXISTING LOGIN SESSION
  useEffect(() => {
    const verifySession = async () => {
      const token = localStorage.getItem("token");

      if (!token) {
        setProfileLoading(false);
        return;
      }

      try {
        const data = await getUserProfile();

        const savedUser = JSON.parse(
          localStorage.getItem("user") || "{}"
        );

        const updatedUser = {
          ...savedUser,
          ...data.user
        };

        setCurrentUser(updatedUser);

        localStorage.setItem(
          "user",
          JSON.stringify(updatedUser)
        );
      } catch {
        logoutUser();
        setCurrentUser(null);
      } finally {
        setProfileLoading(false);
      }
    };

    verifySession();
  }, []);

  // HANDLE INPUT CHANGES
  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  // HANDLE ROLE SELECTION
  const handleRoleChange = (selectedRole) => {
    setRole(selectedRole);
    setError("");
    setMessage("");

    if (selectedRole !== "student") {
      setFormData((previous) => ({
        ...previous,
        roll_number: ""
      }));
    }
  };

  // HANDLE LOGIN AND REGISTRATION
  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setMessage("");
    setLoading(true);

    try {
      const endpoint = isLogin
        ? "/auth/login"
        : "/auth/register";

      const body = isLogin
        ? {
            email: formData.email,
            password: formData.password
          }
        : {
            full_name: formData.full_name,
            email: formData.email,
            password: formData.password,
            role,
            roll_number:
              role === "student"
                ? formData.roll_number
                : null
          };

      const response = await fetch(
        `${API_URL}${endpoint}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(body)
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Something went wrong."
        );
      }

      if (isLogin) {
        // VERIFY SELECTED ROLE
        if (!data.user || data.user.role !== role) {
          throw new Error(
            `This account belongs to ${
              data.user?.role || "another account type"
            }. Please select the correct account type.`
          );
        }

        localStorage.setItem("token", data.token);

        localStorage.setItem(
          "user",
          JSON.stringify(data.user)
        );

        setCurrentUser(data.user);
        setMessage("Login successful!");
      } else {
        setMessage(
          "Registration successful! Please sign in."
        );

        setIsLogin(true);
        setRole("student");

        setFormData({
          full_name: "",
          email: formData.email,
          password: "",
          roll_number: ""
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // HANDLE LOGOUT
  const handleLogout = () => {
    logoutUser();

    setCurrentUser(null);
    setIsLogin(true);
    setRole("student");

    setFormData({
      full_name: "",
      email: "",
      password: "",
      roll_number: ""
    });

    setMessage("");
    setError("");
  };

  // LOADING SCREEN
  if (profileLoading) {
    return (
      <div className="loading-screen">
        Checking your login session...
      </div>
    );
  }

  // ADMIN DASHBOARD
  if (currentUser && currentUser.role === "admin") {
    return (
      <AdminDashboard
        user={currentUser}
        onLogout={handleLogout}
      />
    );
  }

  // INSTRUCTOR DASHBOARD
  if (currentUser && currentUser.role === "instructor") {
    return (
      <InstructorDashboard
        user={currentUser}
        onLogout={handleLogout}
      />
    );
  }

  // STUDENT DASHBOARD
  if (currentUser && currentUser.role === "student") {
    return (
      <StudentDashboard
        user={currentUser}
        onLogout={handleLogout}
      />
    );
  }

  // LOGIN AND REGISTRATION PAGE
  return (
    <div className="auth-container">
      <div className="auth-left">
        <div className="brand">
          <div className="brand-logo">SL</div>
          <h2>Student Learning Platform</h2>
        </div>

        <div className="welcome-content">
          <h1>
            Learn smarter.
            <br />
            Perform better.
          </h1>

          <p>
            Your learning journey, performance insights,
            and academic growth in one place.
          </p>
        </div>

        <div className="auth-footer">
          Student Learning & Performance Analytics Platform
        </div>
      </div>

      <div className="auth-right">
        <div className="auth-card">
          <h2>
            {isLogin ? "Welcome Back!" : "Create Account"}
          </h2>

          <p>
            {isLogin
              ? "Please enter your details to sign in."
              : "Register to start your learning journey."}
          </p>

          {error && (
            <div className="error-message">
              {error}
            </div>
          )}

          {message && (
            <div className="success-message">
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {!isLogin && (
              <>
                <label>Full Name</label>

                <input
                  type="text"
                  name="full_name"
                  placeholder="Enter your full name"
                  value={formData.full_name}
                  onChange={handleChange}
                  required
                />
              </>
            )}

            {/* ROLE SELECTION */}
            <label>
              {isLogin ? "Select Account Type" : "Register As"}
            </label>

            <div className="role-selection">
              <button
                type="button"
                className={`role-option ${
                  role === "student" ? "active" : ""
                }`}
                onClick={() => handleRoleChange("student")}
              >
                <span className="role-icon">🎓</span>
                <span className="role-name">Student</span>
              </button>

              <button
                type="button"
                className={`role-option ${
                  role === "instructor" ? "active" : ""
                }`}
                onClick={() => handleRoleChange("instructor")}
              >
                <span className="role-icon">👨‍🏫</span>
                <span className="role-name">Instructor</span>
              </button>

              <button
                type="button"
                className={`role-option ${
                  role === "admin" ? "active" : ""
                }`}
                onClick={() => handleRoleChange("admin")}
              >
                <span className="role-icon">🛡️</span>
                <span className="role-name">Admin</span>
              </button>
            </div>

            <label>Email Address</label>

            <input
              type="email"
              name="email"
              placeholder="Enter your email"
              value={formData.email}
              onChange={handleChange}
              required
            />

            <label>Password</label>

            <input
              type="password"
              name="password"
              placeholder="Enter your password"
              value={formData.password}
              onChange={handleChange}
              minLength={8}
              required
            />

            {!isLogin && role === "student" && (
              <>
                <label>Roll Number</label>

                <input
                  type="text"
                  name="roll_number"
                  placeholder="Enter your roll number"
                  value={formData.roll_number}
                  onChange={handleChange}
                />
              </>
            )}

            <button
              type="submit"
              className="auth-button"
              disabled={loading}
            >
              {loading
                ? "Please wait..."
                : isLogin
                ? "Sign In"
                : "Create Account"}
            </button>
          </form>

          <div className="auth-switch">
            {isLogin
              ? "Don't have an account?"
              : "Already have an account?"}

            <button
              type="button"
              onClick={() => {
                setIsLogin(!isLogin);
                setRole("student");
                setError("");
                setMessage("");
              }}
            >
              {isLogin ? "Sign Up" : "Sign In"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
