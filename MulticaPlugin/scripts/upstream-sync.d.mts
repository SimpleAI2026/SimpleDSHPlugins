export interface AcceptUpstreamResult {
  accepted: string[];
  baselineCommit: string;
  candidateCommit: string;
}

export function acceptUpstream(options: {
  pluginRoot?: string;
  reportId: string;
  files: string[];
}): AcceptUpstreamResult;
