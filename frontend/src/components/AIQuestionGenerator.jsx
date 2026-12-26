import { API_ORIGIN } from "../config";

import { useEffect, useState } from "react";
import "./AIQuestionGenerator.css";

const API_URL = API_ORIGIN;

function AIQuestionGenerator() {
  const [courses, setCourses] = useState([]);
  const [topics, setTopics] = useState([]);
  const [questions, setQuestions] = useState([]);

  const [courseId, setCourseId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [topic, setTopic] = useState("");

  const [questionType, setQuestionType] = useState("mcq");
  const [difficulty, setDifficulty] = useState("medium");
  const [numberOfQuestions, setNumberOfQuestions] = useState(5);

  const [loadingCourses, setLoadingCourses] = useState(true);
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const getHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem("token")}`,
    "Content-Type": "application/json"
  });

  // LOAD INSTRUCTOR COURSES
  useEffect(() => {
    const loadCourses = async () => {
      try {
        setLoadingCourses(true);

        const response = await fetch(
          `${API_URL}/api/instructor/courses`,
          { headers: getHeaders() }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load courses.");
        }

        setCourses(data.courses || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingCourses(false);
      }
    };

    loadCourses();
  }, []);

  // LOAD EXISTING TOPICS
  useEffect(() => {
    if (!courseId) {
      setTopics([]);
      setTopicId("");
      return;
    }

    const loadTopics = async () => {
      try {
        setLoadingTopics(true);
        setTopics([]);
        setTopicId("");

        const response = await fetch(
          `${API_URL}/api/instructor/ai-questions/topics?course_id=${courseId}`,
          { headers: getHeaders() }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load existing topics.");
        }

        setTopics(data.topics || []);
      } catch (err) {
        console.error("Optional topics could not be loaded:", err);
        setTopics([]);
      } finally {
        setLoadingTopics(false);
      }
    };

    loadTopics();
  }, [courseId]);

  // LOAD ALL GENERATED QUESTIONS
  const loadQuestions = async (selectedCourseId = courseId) => {
    if (!selectedCourseId) {
      setQuestions([]);
      return;
    }

    try {
      setLoadingQuestions(true);

      const response = await fetch(
        `${API_URL}/api/instructor/ai-questions?course_id=${selectedCourseId}`,
        { headers: getHeaders() }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to load questions.");
      }

      setQuestions(data.questions || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingQuestions(false);
    }
  };

  useEffect(() => {
    if (courseId) {
      loadQuestions(courseId);
    } else {
      setQuestions([]);
    }
  }, [courseId]);

  // GROUP QUESTIONS BY GENERATION
  const generationGroups = (() => {
    const groups = new Map();

    questions.forEach((question) => {
      const historyId = question.generation_history_id;

      const key =
        historyId !== null && historyId !== undefined
          ? String(historyId)
          : "older";

      if (!groups.has(key)) {
        groups.set(key, {
          id: key,
          createdAt: question.created_at,
          questions: []
        });
      }

      groups.get(key).questions.push(question);
    });

    const result = Array.from(groups.values());

    result.sort((a, b) => {
      if (a.id === "older") return 1;
      if (b.id === "older") return -1;

      return Number(a.id) - Number(b.id);
    });

    return result;
  })();

  const getOrdinal = (number) => {
    const suffixes = ["th", "st", "nd", "rd"];
    const value = number % 100;

    return (
      number +
      (suffixes[(value - 20) % 10] ||
        suffixes[value] ||
        suffixes[0])
    );
  };

  // GENERATE QUESTIONS
  const handleGenerate = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (!courseId) {
      setError("Please select a course.");
      return;
    }

    if (!topic.trim()) {
      setError("Please enter a chapter or topic name.");
      return;
    }

    try {
      setGenerating(true);

      const response = await fetch(
        `${API_URL}/api/instructor/ai-questions/generate`,
        {
          method: "POST",
          headers: getHeaders(),
          body: JSON.stringify({
            course_id: Number(courseId),
            topic_id: topicId ? Number(topicId) : null,
            topic: topic.trim(),
            question_type: questionType,
            difficulty,
            number_of_questions: Number(numberOfQuestions)
          })
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Question generation failed.");
      }

      setSuccess(
        data.message || "Questions generated and saved successfully!"
      );

      setTopic("");
      setTopicId("");

      await loadQuestions(courseId);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const getQuestionTypeLabel = (type) => {
    const labels = {
      mcq: "Multiple Choice",
      true_false: "True / False",
      short_answer: "Short Answer"
    };

    return labels[type] || type;
  };

  const renderQuestion = (question, index) => (
    <div className="ai-question-item" key={question.id}>
      <div className="ai-question-top">
        <strong>Question {index + 1}</strong>
        <span>{getQuestionTypeLabel(question.question_type)}</span>
        <span>{question.difficulty}</span>
      </div>

      <p className="ai-question-text">
        {question.question_text}
      </p>

      {question.question_type === "mcq" && (
        <div className="ai-question-options">
          {["a", "b", "c", "d"].map((option) => (
            <div key={option}>
              <strong>{option.toUpperCase()}.</strong>{" "}
              {question[`option_${option}`]}
            </div>
          ))}

          <p>
            <strong>Correct option:</strong>{" "}
            {question.correct_option}
          </p>
        </div>
      )}

      {question.question_type !== "mcq" && (
        <p className="ai-question-answer">
          <strong>Correct answer:</strong>{" "}
          {question.correct_answer}
        </p>
      )}

      {question.explanation && (
        <p className="ai-question-explanation">
          <strong>Explanation:</strong> {question.explanation}
        </p>
      )}
    </div>
  );

  return (
    <div className="ai-generator-page">
      <div className="ai-generator-heading">
        <div>
          <h1>AI Question Generator</h1>
          <p>
            Generate course-related questions automatically using Gemini AI.
          </p>
        </div>
        <div className="ai-generator-heading-icon">🤖</div>
      </div>

      <div className="ai-generator-card">
        <div className="ai-generator-card-heading">
          <h2>Generate New Questions</h2>
          <p>
            Select a course and enter any topic to generate questions.
          </p>
        </div>

        {error && (
          <div className="ai-generator-alert error">{error}</div>
        )}

        {success && (
          <div className="ai-generator-alert success">{success}</div>
        )}

        <form onSubmit={handleGenerate}>
          <div className="ai-generator-form-grid">
            <div className="ai-form-group">
              <label>Select Course *</label>

              <select
                value={courseId}
                onChange={(e) => {
                  setCourseId(e.target.value);
                  setTopic("");
                  setTopicId("");
                  setError("");
                  setSuccess("");
                }}
                required
              >
                <option value="">
                  {loadingCourses ? "Loading courses..." : "Choose a course"}
                </option>

                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="ai-form-group">
              <label>Chapter / Topic Name *</label>

              <input
                type="text"
                value={topic}
                onChange={(e) => {
                  setTopic(e.target.value);
                  if (e.target.value.trim()) {
                    setTopicId("");
                  }
                }}
                placeholder="Example: SQL Joins, Python Pandas, Data Mining..."
                maxLength={150}
                required
              />

              <small>
                Enter any topic. It does not need to exist in the database.
              </small>
            </div>

            <div className="ai-form-group">
              <label>Existing Topics (Optional)</label>

              <select
                value={topicId}
                onChange={(e) => {
                  const selectedId = e.target.value;
                  setTopicId(selectedId);

                  const selectedTopic = topics.find(
                    (item) => String(item.id) === selectedId
                  );

                  if (selectedTopic) {
                    setTopic(
                      selectedTopic.title ||
                      selectedTopic.topic_name ||
                      selectedTopic.name ||
                      ""
                    );
                  }
                }}
                disabled={!courseId || loadingTopics || topics.length === 0}
              >
                <option value="">
                  {loadingTopics
                    ? "Loading existing topics..."
                    : topics.length === 0
                    ? "No predefined topics available"
                    : "Choose an existing topic"}
                </option>

                {topics.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title || item.topic_name || item.name}
                  </option>
                ))}
              </select>

              <small>
                You can ignore this dropdown and enter any topic above.
              </small>
            </div>

            <div className="ai-form-group">
              <label>Question Type *</label>

              <select
                value={questionType}
                onChange={(e) => setQuestionType(e.target.value)}
              >
                <option value="mcq">Multiple Choice (MCQ)</option>
                <option value="true_false">True / False</option>
                <option value="short_answer">Short Answer</option>
              </select>
            </div>

            <div className="ai-form-group">
              <label>Difficulty Level *</label>

              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>

            <div className="ai-form-group">
              <label>Number of Questions *</label>

              <select
                value={numberOfQuestions}
                onChange={(e) => setNumberOfQuestions(e.target.value)}
              >
                {[1, 2, 3, 5, 10, 15, 20].map((number) => (
                  <option key={number} value={number}>
                    {number} Questions
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="ai-generator-note">
            <span>ℹ️</span>
            Generated questions are automatically saved and made available
            for assessment use. No manual review step is required.
          </div>

          <button
            type="submit"
            className="ai-generate-button"
            disabled={generating || loadingCourses || courses.length === 0}
          >
            {generating ? "Generating Questions..." : "✨ Generate Questions"}
          </button>
        </form>
      </div>

      <div className="ai-generated-section">
        <div className="ai-generated-heading">
          <div>
            <h2>Generated Questions</h2>
            <p>Each generation is saved and displayed separately.</p>
          </div>

          <span className="ai-question-count">
            {questions.length} Questions
          </span>
        </div>

        {!courseId ? (
          <div className="ai-empty-state">
            Select a course to view its generated questions.
          </div>
        ) : loadingQuestions ? (
          <div className="ai-empty-state">
            Loading generated questions...
          </div>
        ) : questions.length === 0 ? (
          <div className="ai-empty-state">
            <span>📝</span>
            <h3>No Generated Questions Yet</h3>
            <p>Generate questions to see them listed here.</p>
          </div>
        ) : (
          <div className="ai-generation-groups">
            {generationGroups.map((group, index) => (
              <details
                className="ai-generation-group"
                key={group.id}
                open={index === generationGroups.length - 1}
              >
                <summary>
                  <strong>
                    {group.id === "older"
                      ? "Previously Generated Questions"
                      : `${getOrdinal(index + 1)} Generated`}
                  </strong>

                  <span className="ai-question-count">
                    {group.questions.length} Questions
                  </span>
                </summary>

                <div className="ai-question-list">
                  {group.questions.map((question, questionIndex) =>
                    renderQuestion(question, questionIndex)
                  )}
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default AIQuestionGenerator;
