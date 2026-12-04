import { useEffect, useRef, useState } from "react";
import {
    getProjects,
    createProject,
    deleteProject,
    getJenkinsStatus,
    getJenkinsHistory,
    triggerJenkins,
    getLogs,
    getJenkinsStages
} from "../services/api";

import Sidebar     from "../components/Sidebar";
import Topbar      from "../components/Topbar";
import PipelineViz from "../components/PipelineViz";
import ProjectCard from "./Components/ProjectCard";

/* Ã¢â€â‚¬Ã¢â€â‚¬ Inline SVG icons Ã¢â€â‚¬Ã¢â€â‚¬ */
const IcoPlus = () => (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
    </svg>
);

const IcoArrowRight = () => (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M2 6h8M7 3l3 3-3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
);

const IcoFolder = () => (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <path d="M2 6a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V6z"
              stroke="currentColor" strokeWidth="1.4" fill="none"/>
    </svg>
);

const IcoX = () => (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
    </svg>
);

const IcoExternalLink = () => (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M5 2H2a1 1 0 00-1 1v7a1 1 0 001 1h7a1 1 0 001-1V7M7 1h4m0 0v4m0-4L5 7"
              stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
);

/* Ã¢â€â‚¬Ã¢â€â‚¬ Stage status dot Ã¢â€â‚¬Ã¢â€â‚¬ */
const StageDot = ({ status }) => {
    const color =
        status === "SUCCESS"    ? "#22c55e" :
        status === "FAILED"     ? "#ef4444" :
        status === "IN_PROGRESS"? "#f59e0b" :
        status === "SKIPPED"    ? "#6b7280" : "#6b7280";
    return (
        <span style={{
            display: "inline-block", width: 8, height: 8,
            borderRadius: "50%", backgroundColor: color,
            flexShrink: 0,
            boxShadow: status === "IN_PROGRESS" ? `0 0 6px ${color}` : "none",
            animation: status === "IN_PROGRESS" ? "pulse 1.2s ease-in-out infinite" : "none"
        }} />
    );
};

/* Ã¢â€â‚¬Ã¢â€â‚¬ Helper: is message an error? Ã¢â€â‚¬Ã¢â€â‚¬ */
const isError = (msg) => {
    if (!msg) return false;
    const l = msg.toLowerCase();
    return l.includes("fail") || l.includes("error") ||
           l.includes("invalid") || l.includes("exist") ||
           l.includes("wrong") || l.includes("reject");
};

function Dashboard({ user, onLogout }) {

    /* Ã¢â€â‚¬Ã¢â€â‚¬ State Ã¢â€â‚¬Ã¢â€â‚¬ */
    const [projects,       setProjects]       = useState([]);
    const [showForm,       setShowForm]       = useState(false);
    const [name,           setName]           = useState("");
    const [repositoryUrl,  setRepositoryUrl]  = useState("");
    const [branch,         setBranch]         = useState("main");
    const [targetDir,      setTargetDir]      = useState(".");
    const [message,        setMessage]        = useState("");
    const [loading,        setLoading]        = useState(false);

    const [jenkinsBuild,   setJenkinsBuild]   = useState(null);
    const [jenkinsHistory, setJenkinsHistory] = useState([]);
    const [jenkinsError,   setJenkinsError]   = useState("");

    // Live logs state
    const [showLogs,     setShowLogs]     = useState(false);
    const [buildLogs,    setBuildLogs]    = useState("");
    const [logsLoading,  setLogsLoading]  = useState(false);
    const [pipelineStages, setPipelineStages] = useState([]);

    const logsEndRef = useRef(null);
    const pollRef    = useRef(null);

    /* Ã¢â€â‚¬Ã¢â€â‚¬ Auto-scroll logs Ã¢â€â‚¬Ã¢â€â‚¬ */
    useEffect(() => {
        if (showLogs && logsEndRef.current) {
            logsEndRef.current.scrollIntoView({ behavior: "smooth" });
        }
    }, [buildLogs, showLogs]);

    /* Ã¢â€â‚¬Ã¢â€â‚¬ Load Jenkins data Ã¢â€â‚¬Ã¢â€â‚¬ */
    const loadJenkinsData = async () => {
        try {
            const [statusData, historyData] = await Promise.all([
                getJenkinsStatus(),
                getJenkinsHistory()
            ]);
            setJenkinsBuild(statusData.build || null);
            setJenkinsHistory(historyData.builds || []);
            setJenkinsError("");
        } catch (error) {
            setJenkinsError(error.message || "Jenkins connection failed");
        }
    };

    /* Ã¢â€â‚¬Ã¢â€â‚¬ Load build logs and stages Ã¢â€â‚¬Ã¢â€â‚¬ */
    const loadLogs = async (buildNum = "lastBuild") => {
        setLogsLoading(true);
        try {
            const [logsData, stagesData] = await Promise.all([
                getLogs(buildNum),
                getJenkinsStages(buildNum)
            ]);
            setBuildLogs(logsData.logs || "");
            setPipelineStages(stagesData.stages || []);
        } catch {
            /* non-fatal */
        } finally {
            setLogsLoading(false);
        }
    };

    /* Ã¢â€â‚¬Ã¢â€â‚¬ Fast polling (5 s) while a build is running Ã¢â€â‚¬Ã¢â€â‚¬ */
    const startFastPoll = () => {
        if (pollRef.current) clearInterval(pollRef.current);
        pollRef.current = setInterval(async () => {
            await loadJenkinsData();
            await loadLogs();
            // Stop fast poll when build finishes
            setJenkinsBuild(prev => {
                if (prev && !prev.building) {
                    clearInterval(pollRef.current);
                    pollRef.current = null;
                }
                return prev;
            });
        }, 5000);
    };

    const loadProjects = async () => {
        try {
            const data = await getProjects(user.id);
            setProjects(data);
        } catch (error) {
            setMessage(error.message);
        }
    };

    useEffect(() => { loadProjects(); }, [user.id]);

    /* Ã¢â€â‚¬Ã¢â€â‚¬ 15-second steady-state poll Ã¢â€â‚¬Ã¢â€â‚¬ */
    useEffect(() => {
        loadJenkinsData();
        const id = setInterval(loadJenkinsData, 15000);
        return () => { clearInterval(id); if (pollRef.current) clearInterval(pollRef.current); };
    }, []);

    /* Ã¢â€â‚¬Ã¢â€â‚¬ Start fast poll when build begins running Ã¢â€â‚¬Ã¢â€â‚¬ */
    useEffect(() => {
        if (jenkinsBuild?.building && !pollRef.current) {
            startFastPoll();
            if (showLogs) loadLogs();
        }
    }, [jenkinsBuild?.building]);

    /* Ã¢â€â‚¬Ã¢â€â‚¬ Derived stats Ã¢â€â‚¬Ã¢â€â‚¬ */
    const successBuilds = jenkinsHistory.filter(b => b.result === "SUCCESS").length;
    const failedBuilds  = jenkinsHistory.filter(b => b.result === "FAILURE").length;
    const deployUrl     = jenkinsBuild?.deployUrl || null;

    /* Ã¢â€â‚¬Ã¢â€â‚¬ Handlers Ã¢â€â‚¬Ã¢â€â‚¬ */
    const handleAddProject = async (event) => {
        event.preventDefault();
        setMessage("");
        setLoading(true);
        try {
            const data = await createProject({
                user_id: user.id,
                name,
                repository_url: repositoryUrl,
                branch,
                target_dir: targetDir,
            });
            setMessage(data.message);
            setName("");
            setRepositoryUrl("");
            setBranch("main");
            setTargetDir(".");
            setShowForm(false);
            await loadProjects();
        } catch (error) {
            setMessage(error.message);
        } finally {
            setLoading(false);
        }
    };

    const handleDeploy = async (project) => {
        try {
            setMessage(`Triggering Jenkins pipeline for "${project.name}"Ã¢â‚¬Â¦`);
            setBuildLogs("");
            setPipelineStages([]);
            setShowLogs(true);
            const data = await triggerJenkins(project);
            const msg = data.running
                ? `A build is already in progress. Showing logs below.`
                : (data.message || "Jenkins pipeline triggered successfully.");
            setMessage(msg);
            // Start fast poll and immediately fetch logs
            setTimeout(async () => {
                await loadJenkinsData();
                await loadLogs();
                startFastPoll();
            }, 3000);
        } catch (error) {
            setMessage(error.message || "Unable to connect to Jenkins.");
        }
    };

    const handleDeleteProject = async (projectId) => {
        try {
            await deleteProject(projectId, user.id);
            setMessage("Project deleted.");
            await loadProjects();
        } catch (error) {
            setMessage(error.message);
        }
    };

    /* Ã¢â€â‚¬Ã¢â€â‚¬ Build status color helpers Ã¢â€â‚¬Ã¢â€â‚¬ */
    const buildResultColor = (result) =>
        result === "SUCCESS" ? "#22c55e" :
        result === "FAILURE" ? "#ef4444" :
        result === "RUNNING" ? "#f59e0b" : "#94a3b8";

    const buildResultBg = (result) =>
        result === "SUCCESS" ? "rgba(34,197,94,0.08)" :
        result === "FAILURE" ? "rgba(239,68,68,0.08)" :
        result === "RUNNING" ? "rgba(245,158,11,0.08)" : "rgba(148,163,184,0.08)";

    const buildResultBorder = (result) =>
        result === "SUCCESS" ? "rgba(34,197,94,0.25)" :
        result === "FAILURE" ? "rgba(239,68,68,0.25)" :
        result === "RUNNING" ? "rgba(245,158,11,0.25)" : "rgba(148,163,184,0.25)";

    return (
        <div className="app-layout">

            {/* Sidebar */}
            <Sidebar />

            {/* Main area */}
            <div className="main-area">

                {/* Topbar */}
                <Topbar user={user} onLogout={onLogout} />

                {/* Content */}
                <main className="dash-content">

                    {/* Ã¢â€¢ÂÃ¢â€¢Â HERO Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    <section className="dash-hero" aria-label="Dashboard overview">

                        <div className="hero-kicker" aria-hidden="true">
                            Cloud Deployment Center
                        </div>

                        <h1 className="hero-h1">
                            YOUR CODE&apos;S FASTEST<br />
                            PATH TO <span className="h1-accent">CLOUD</span><br />
                            PRODUCTION.
                        </h1>

                        <p className="hero-sub">
                            Build, deploy, and monitor applications through an
                            automated CI/CD workflow powered by Jenkins, Docker,
                            and Kubernetes.
                        </p>

                        <div className="hero-actions">
                            <button
                                className="btn-primary"
                                onClick={() => setShowForm(!showForm)}
                                aria-expanded={showForm}
                                aria-controls="add-project-panel"
                            >
                                <IcoPlus aria-hidden="true" />
                                Deploy Project
                            </button>

                            <button className="btn-outline" onClick={() => {
                                setShowLogs(true);
                                loadLogs();
                            }}>
                                View Logs
                                <IcoArrowRight aria-hidden="true" />
                            </button>
                        </div>

                    </section>


                    {/* Ã¢â€¢ÂÃ¢â€¢Â STATS Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    <section className="stats-strip" aria-label="Key statistics">

                        <div className="stat-cell">
                            <div className="stat-pip pip-purple" aria-hidden="true" />
                            <div className="stat-tag">Projects</div>
                            <div className="stat-num">{projects.length}</div>
                            <div className="stat-hint">GitHub repositories</div>
                        </div>

                        <div className="stat-cell">
                            <div className="stat-pip pip-cyan" aria-hidden="true" />
                            <div className="stat-tag">Deployments</div>
                            <div className="stat-num">{jenkinsHistory.length}</div>
                            <div className="stat-hint">Jenkins builds</div>
                        </div>

                        <div className="stat-cell">
                            <div className="stat-pip pip-green" aria-hidden="true" />
                            <div className="stat-tag">Successful</div>
                            <div className="stat-num">{successBuilds}</div>
                            <div className="stat-hint">Build successes</div>
                        </div>

                        <div className="stat-cell">
                            <div className="stat-pip pip-orange" aria-hidden="true" />
                            <div className="stat-tag">Failed</div>
                            <div className="stat-num">{failedBuilds}</div>
                            <div className="stat-hint">Build failures</div>
                        </div>

                    </section>


                    {/* Ã¢â€¢ÂÃ¢â€¢Â ADD PROJECT PANEL Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    {showForm && (
                        <div
                            className="add-panel"
                            id="add-project-panel"
                            role="region"
                            aria-label="Add new project"
                        >
                            <div className="add-panel-head">
                                <div className="add-panel-head-text">
                                    <h2>Add GitHub Project</h2>
                                    <p>Connect a repository to DeployVerse</p>
                                </div>
                                <button
                                    className="close-btn"
                                    onClick={() => setShowForm(false)}
                                    aria-label="Close panel"
                                >
                                    Ãƒâ€”
                                </button>
                            </div>

                            <div className="add-panel-body">
                                <form className="proj-form" onSubmit={handleAddProject}>

                                    <div className="form-grp">
                                        <label className="form-lbl" htmlFor="proj-name">
                                            Project Name
                                        </label>
                                        <input
                                            id="proj-name"
                                            className="form-inp"
                                            type="text"
                                            placeholder="my-api-service"
                                            value={name}
                                            onChange={(e) => setName(e.target.value)}
                                            required
                                        />
                                    </div>

                                    <div className="form-grp">
                                        <label className="form-lbl" htmlFor="proj-repo">
                                            Repository URL
                                        </label>
                                        <input
                                            id="proj-repo"
                                            className="form-inp"
                                            type="url"
                                            placeholder="https://github.com/username/project"
                                            value={repositoryUrl}
                                            onChange={(e) => setRepositoryUrl(e.target.value)}
                                            required
                                        />
                                    </div>

                                    <div className="form-grp">
                                        <label className="form-lbl" htmlFor="proj-branch">
                                            Branch
                                        </label>
                                        <input
                                            id="proj-branch"
                                            className="form-inp"
                                            type="text"
                                            placeholder="main"
                                            value={branch}
                                            onChange={(e) => setBranch(e.target.value)}
                                        />
                                    </div>

                                    <div className="form-grp">
                                        <label className="form-lbl" htmlFor="proj-target-dir">
                                            Target Directory
                                            <span style={{ color: "#6b7280", fontWeight: 400, marginLeft: "0.4rem", fontSize: "0.72rem" }}>
                                                (use &quot;.&quot; for repo root)
                                            </span>
                                        </label>
                                        <input
                                            id="proj-target-dir"
                                            className="form-inp"
                                            type="text"
                                            placeholder=". or Backend or src/app"
                                            value={targetDir}
                                            onChange={(e) => setTargetDir(e.target.value)}
                                        />
                                    </div>

                                    <div className="form-actions">
                                        <button
                                            type="button"
                                            className="btn-sm-outline"
                                            onClick={() => setShowForm(false)}
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="submit"
                                            className="btn-primary"
                                            disabled={loading}
                                        >
                                            {loading ? "Adding\u2026" : "Add Project"}
                                        </button>
                                    </div>

                                </form>
                            </div>
                        </div>
                    )}


                    {/* Ã¢â€¢ÂÃ¢â€¢Â NOTIFICATION Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    {message && (
                        <div
                            className={`notify ${isError(message) ? "err" : "ok"}`}
                            role="alert"
                            aria-live="polite"
                        >
                            <span aria-hidden="true">
                                {isError(message) ? "Ã¢Å“â€¢" : "Ã¢Å“â€œ"}
                            </span>
                            {message}
                        </div>
                    )}


                    {/* Ã¢â€¢ÂÃ¢â€¢Â JENKINS STATUS BANNER Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    {(jenkinsBuild || jenkinsError) && (
                        <div style={{
                            padding: "0.75rem 1rem",
                            borderRadius: "8px",
                            background: jenkinsError
                                ? "rgba(239,68,68,0.08)"
                                : buildResultBg(jenkinsBuild?.result),
                            border: `1px solid ${jenkinsError
                                ? "rgba(239,68,68,0.25)"
                                : buildResultBorder(jenkinsBuild?.result)}`,
                            fontSize: "0.82rem",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "0.8rem",
                            marginBottom: "1rem",
                            flexWrap: "wrap",
                        }}>
                            {jenkinsError ? (
                                <span style={{ color: "#ef4444" }}>Ã¢Å¡Â  Jenkins: {jenkinsError}</span>
                            ) : (
                                <span>
                                    Jenkins Build{" "}
                                    <strong>#{jenkinsBuild.number}</strong>
                                    {" Ã¢â‚¬â€ "}
                                    <span style={{
                                        color: buildResultColor(jenkinsBuild.result),
                                        fontWeight: 700,
                                    }}>
                                        {jenkinsBuild.building ? "RunningÃ¢â‚¬Â¦" : (jenkinsBuild.result || "Unknown")}
                                    </span>
                                    {jenkinsBuild.projectType && (
                                        <span style={{ color: "#94a3b8", marginLeft: "0.5rem" }}>
                                            [{jenkinsBuild.projectType}]
                                        </span>
                                    )}
                                </span>
                            )}
                            <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                                {jenkinsBuild?.building && (
                                    <span style={{
                                        fontSize: "0.72rem", color: "#f59e0b",
                                        animation: "pulse 1.2s ease-in-out infinite"
                                    }}>Ã¢Å¸Â³ BuildingÃ¢â‚¬Â¦</span>
                                )}
                                <button
                                    onClick={() => { setShowLogs(!showLogs); if (!showLogs) loadLogs(); }}
                                    style={{
                                        background: "rgba(255,255,255,0.08)",
                                        border: "1px solid rgba(255,255,255,0.12)",
                                        borderRadius: "4px", padding: "0.2rem 0.5rem",
                                        color: "#e2e8f0", cursor: "pointer", fontSize: "0.75rem"
                                    }}
                                >
                                    {showLogs ? "Hide Logs" : "Show Logs"}
                                </button>
                            </div>
                        </div>
                    )}


                    {/* Ã¢â€¢ÂÃ¢â€¢Â DEPLOY URL BANNER Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    {deployUrl && deployUrl !== "not deployed" && (
                        <div style={{
                            padding: "0.75rem 1rem",
                            borderRadius: "8px",
                            background: "rgba(34,197,94,0.06)",
                            border: "1px solid rgba(34,197,94,0.3)",
                            fontSize: "0.84rem",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.8rem",
                            marginBottom: "1rem",
                        }}>
                            <span style={{ color: "#22c55e", fontWeight: 700, fontSize: "1rem" }}>Ã¢Å“â€œ</span>
                            <div>
                                <div style={{ color: "#94a3b8", fontSize: "0.72rem", marginBottom: "0.2rem" }}>
                                    APPLICATION DEPLOYED
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                                    <span style={{ color: "#e2e8f0" }}>Live URL:</span>
                                    <a
                                        href={deployUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{
                                            color: "#38bdf8",
                                            textDecoration: "none",
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: "0.3rem",
                                            fontFamily: "monospace",
                                        }}
                                    >
                                        {deployUrl} <IcoExternalLink />
                                    </a>
                                    <span style={{ color: "#6b7280", fontSize: "0.72rem" }}>
                                        (or run: minikube service {jenkinsBuild?.repoShort?.split("/")[1]} --url)
                                    </span>
                                </div>
                                {jenkinsBuild?.imageName && (
                                    <div style={{ color: "#6b7280", fontSize: "0.72rem", marginTop: "0.2rem" }}>
                                        Image: <code style={{ color: "#94a3b8" }}>{jenkinsBuild.imageName}</code>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}


                    {/* Ã¢â€¢ÂÃ¢â€¢Â PIPELINE STAGE TRACKER Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    {pipelineStages.length > 0 && (
                        <div style={{
                            background: "rgba(255,255,255,0.03)",
                            border: "1px solid rgba(255,255,255,0.08)",
                            borderRadius: "8px",
                            padding: "0.75rem 1rem",
                            marginBottom: "1rem",
                            fontSize: "0.8rem",
                        }}>
                            <div style={{ color: "#94a3b8", marginBottom: "0.5rem", fontSize: "0.72rem" }}>
                                PIPELINE STAGES
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                                {pipelineStages.map((s, i) => (
                                    <div key={i} style={{
                                        display: "flex", alignItems: "center", gap: "0.4rem",
                                        background: "rgba(255,255,255,0.05)",
                                        border: "1px solid rgba(255,255,255,0.08)",
                                        borderRadius: "4px", padding: "0.2rem 0.5rem",
                                        color: s.status === "SUCCESS" ? "#22c55e" :
                                               s.status === "FAILED"  ? "#ef4444" :
                                               s.status === "IN_PROGRESS" ? "#f59e0b" : "#6b7280"
                                    }}>
                                        <StageDot status={s.status} />
                                        <span>{s.name}</span>
                                        {s.duration && (
                                            <span style={{ color: "#6b7280", fontSize: "0.68rem" }}>
                                                ({(s.duration / 1000).toFixed(1)}s)
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}


                    {/* Ã¢â€¢ÂÃ¢â€¢Â LIVE BUILD LOGS Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    {showLogs && (
                        <div style={{
                            background: "#0d1117",
                            border: "1px solid rgba(255,255,255,0.1)",
                            borderRadius: "8px",
                            padding: "0",
                            marginBottom: "1.5rem",
                            overflow: "hidden",
                        }}>
                            {/* Log header */}
                            <div style={{
                                display: "flex", alignItems: "center",
                                justifyContent: "space-between",
                                padding: "0.5rem 0.75rem",
                                borderBottom: "1px solid rgba(255,255,255,0.08)",
                                background: "rgba(255,255,255,0.03)",
                            }}>
                                <span style={{ color: "#94a3b8", fontSize: "0.75rem", fontWeight: 600 }}>
                                    BUILD CONSOLE OUTPUT
                                    {jenkinsBuild?.number && ` Ã¢â‚¬â€ Build #${jenkinsBuild.number}`}
                                    {jenkinsBuild?.building && (
                                        <span style={{ color: "#f59e0b", marginLeft: "0.5rem" }}>Ã¢â€”Â LIVE</span>
                                    )}
                                </span>
                                <div style={{ display: "flex", gap: "0.4rem" }}>
                                    <button
                                        onClick={() => loadLogs()}
                                        title="Refresh logs"
                                        style={{
                                            background: "rgba(255,255,255,0.06)",
                                            border: "1px solid rgba(255,255,255,0.1)",
                                            borderRadius: "4px", padding: "0.15rem 0.4rem",
                                            color: "#e2e8f0", cursor: "pointer", fontSize: "0.72rem"
                                        }}
                                    >
                                        Ã¢â€ Âº Refresh
                                    </button>
                                    <button
                                        onClick={() => setShowLogs(false)}
                                        title="Close logs"
                                        style={{
                                            background: "transparent",
                                            border: "none", cursor: "pointer",
                                            color: "#6b7280", display: "flex", alignItems: "center"
                                        }}
                                    >
                                        <IcoX />
                                    </button>
                                </div>
                            </div>

                            {/* Log body */}
                            <div style={{
                                height: "320px", overflowY: "auto",
                                padding: "0.75rem",
                                fontFamily: "'JetBrains Mono', 'Cascadia Code', monospace",
                                fontSize: "0.72rem",
                                lineHeight: 1.6,
                                color: "#c9d1d9",
                                whiteSpace: "pre-wrap",
                                wordBreak: "break-word",
                            }}>
                                {logsLoading && !buildLogs ? (
                                    <span style={{ color: "#6b7280" }}>Loading console outputÃ¢â‚¬Â¦</span>
                                ) : buildLogs ? (
                                    <>
                                        {buildLogs
                                            .split("\n")
                                            .map((line, i) => {
                                                const isStage  = line.includes("STAGE") && line.includes("===");
                                                const isOk     = line.includes("Ã¢Å“â€¦") || line.includes("DEPLOYED") || line.includes("SUCCEEDED");
                                                const isFail   = line.includes("Ã¢ÂÅ’") || line.includes("FAILED") || line.includes("ERROR");
                                                const isWarn   = line.includes("Ã¢Å¡Â ") || line.includes("WARNING");
                                                const color    = isOk ? "#22c55e" : isFail ? "#ef4444" : isWarn ? "#f59e0b" : isStage ? "#38bdf8" : "inherit";
                                                return (
                                                    <div key={i} style={{ color }}>
                                                        {line}
                                                    </div>
                                                );
                                            })
                                        }
                                        <div ref={logsEndRef} />
                                    </>
                                ) : (
                                    <span style={{ color: "#6b7280" }}>No logs yet. Trigger a build to see output.</span>
                                )}
                            </div>
                        </div>
                    )}


                    {/* Ã¢â€¢ÂÃ¢â€¢Â PROJECTS Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    <section className="projects-section" aria-label="Your projects">
                        <div className="sec-head">
                            <div className="sec-head-left">
                                <div className="sec-kicker">GitHub Repositories</div>
                                <h2 className="sec-title">Your Projects</h2>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                <span className="count-badge" aria-label={`${projects.length} projects`}>
                                    {projects.length}{" "}
                                    {projects.length === 1 ? "project" : "projects"}
                                </span>
                                <button
                                    className="btn-primary"
                                    onClick={() => setShowForm(true)}
                                    aria-label="Add new project"
                                >
                                    <IcoPlus aria-hidden="true" /> Add Project
                                </button>
                            </div>
                        </div>

                        {projects.length === 0 ? (

                            <div className="empty-state">
                                <div className="empty-icon" aria-hidden="true">
                                    <IcoFolder />
                                </div>
                                <h3>No projects yet</h3>
                                <p>
                                    Connect your first GitHub repository to start
                                    using the DeployVerse pipeline.
                                </p>
                                <button
                                    className="btn-primary"
                                    onClick={() => setShowForm(true)}
                                >
                                    <IcoPlus aria-hidden="true" />
                                    Add Your First Project
                                </button>
                            </div>

                        ) : (

                            <div className="projects-grid">
                                {projects.map((project) => (
                                    <ProjectCard
                                        key={project.id}
                                        project={project}
                                        onDeploy={() => handleDeploy(project)}
                                        onDelete={() => handleDeleteProject(project.id)}
                                    />
                                ))}
                            </div>

                        )}
                    </section>


                    {/* Ã¢â€¢ÂÃ¢â€¢Â PIPELINE Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
                    <PipelineViz build={jenkinsBuild} />

                </main>

            </div>
        </div>
    );
}

export default Dashboard;
