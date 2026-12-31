/**
 * com.sandbox.git/getGitState 1.0.4
 * Returns the Git state of this Orchestrator as a JSON string: ahead, behind, localHead, modifiedFiles, remoteBranch.
 * @return {string}
 */
var text = System.getModule("com.sandbox.git").callOrchestratorApi("GET", "/vco/api/content-repositories/state", null);
var state = JSON.parse(text);
if (state.error) {
    throw "[LAB][getGitState] Orchestrator reports a Git error: " + state.error;
}
if (!state.repositoryName) {
    throw "[LAB][getGitState] No active Git repository. Add one under Administration first.";
}
System.log("[LAB][getGitState] " + state.repositoryName + " (" + state.remoteBranch + "): ahead " +
    (state.ahead || 0) + ", behind " + (state.behind || 0));
return text;
