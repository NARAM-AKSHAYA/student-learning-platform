import { API_BASE_URL } from "../config";

import { useState } from "react";
import "./StudentAIAssistant.css";

const API_URL = API_BASE_URL;

const StudentAIAssistant = () => {
    const [messages, setMessages] = useState([
        {
            role: "assistant",
            text: "Hello! 👋 I'm your Student AI Learning Assistant. Ask me anything about courses, assessments, results, learning materials, or using your Student Learning Platform."
        }
    ]);

    const [input, setInput] = useState("");
    const [loading, setLoading] = useState(false);

    const sendMessage = async (messageText = input) => {
        const message = messageText.trim();

        if (!message || loading) return;

        setMessages(previous => [
            ...previous,
            { role: "user", text: message }
        ]);

        setInput("");
        setLoading(true);

        try {
            const response = await fetch(
                `${API_URL}/student/ai-assistant/chat`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${localStorage.getItem("token")}`
                    },
                    body: JSON.stringify({ message })
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to get an answer"
                );
            }

            setMessages(previous => [
                ...previous,
                {
                    role: "assistant",
                    text: data.answer
                }
            ]);

        } catch (error) {
            setMessages(previous => [
                ...previous,
                {
                    role: "assistant",
                    text: error.message || "Something went wrong. Please try again."
                }
            ]);
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = (event) => {
        event.preventDefault();
        sendMessage();
    };

    const suggestions = [
        "How do I enroll in a course?",
        "Where can I see my assessment results?",
        "How can I access learning materials?",
        "What does auto-submitted mean?"
    ];

    return (
        <div className="student-ai-page">

            <div className="student-ai-header">
                <div className="student-ai-heading">
                    <div className="student-ai-icon">✧</div>

                    <div>
                        <h2>AI Learning Assistant</h2>
                        <p>
                            Your personal assistant for learning
                            and platform guidance.
                        </p>
                    </div>
                </div>

                <div className="student-ai-status">
                    <span></span>
                    AI Assistant
                </div>
            </div>

            <div className="student-ai-chat">

                <div className="student-ai-messages">

                    {messages.map((message, index) => (
                        <div
                            key={index}
                            className={`student-ai-message ${message.role}`}
                        >
                            {message.role === "assistant" && (
                                <div className="student-ai-avatar">
                                    ✧
                                </div>
                            )}

                            <div className="student-ai-bubble">
                                <div className="student-ai-sender">
                                    {message.role === "assistant"
                                        ? "AI Assistant"
                                        : "You"}
                                </div>

                                <div className="student-ai-text">
                                    {message.text}
                                </div>
                            </div>

                            {message.role === "user" && (
                                <div className="student-ai-user-avatar">
                                    You
                                </div>
                            )}
                        </div>
                    ))}

                    {loading && (
                        <div className="student-ai-message assistant">
                            <div className="student-ai-avatar">✧</div>

                            <div className="student-ai-bubble">
                                <div className="student-ai-sender">
                                    AI Assistant
                                </div>

                                <div className="student-ai-typing">
                                    <span></span>
                                    <span></span>
                                    <span></span>
                                </div>
                            </div>
                        </div>
                    )}

                </div>

                {messages.length === 1 && (
                    <div className="student-ai-suggestions">
                        <h3>Suggested questions</h3>

                        <div className="student-ai-suggestion-list">
                            {suggestions.map((suggestion, index) => (
                                <button
                                    key={index}
                                    type="button"
                                    onClick={() => sendMessage(suggestion)}
                                    disabled={loading}
                                >
                                    {suggestion}
                                    <span>→</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <form
                    className="student-ai-input-area"
                    onSubmit={handleSubmit}
                >
                    <input
                        type="text"
                        value={input}
                        onChange={event => setInput(event.target.value)}
                        placeholder="Ask something about your learning platform..."
                        maxLength={2000}
                        disabled={loading}
                    />

                    <button
                        type="submit"
                        disabled={!input.trim() || loading}
                    >
                        {loading ? "..." : "Send"}
                        <span>➤</span>
                    </button>
                </form>

                <p className="student-ai-footer">
                    AI-generated answers may occasionally be inaccurate.
                    Please verify important information.
                </p>

            </div>
        </div>
    );
};

export default StudentAIAssistant;
