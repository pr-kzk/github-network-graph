const API_ORIGIN = 'https://chromewebstore.googleapis.com';
const ACTIVE_SUBMISSION_STATES = new Set(['PENDING_REVIEW', 'STAGED']);

const hasVersion = (revision, version) =>
  revision?.distributionChannels?.some((channel) => channel.crxVersion === version) ?? false;

export async function submitToStore({
  publisherId,
  extensionId,
  accessToken,
  version,
  zip,
  fetch = globalThis.fetch,
  pollIntervalMs = 5_000,
  maxPolls = 60,
}) {
  const item = `publishers/${publisherId}/items/${extensionId}`;

  const request = async (path, init = {}) => {
    const response = await fetch(`${API_ORIGIN}/${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${path} failed (${response.status}): ${text}`);
    return JSON.parse(text);
  };
  const fetchStatus = () => request(`v2/${item}:fetchStatus`);

  const { publishedItemRevisionStatus: published, submittedItemRevisionStatus: submitted } =
    await fetchStatus();
  const isSubmissionActive = ACTIVE_SUBMISSION_STATES.has(submitted?.state);

  if (hasVersion(published, version) || (isSubmissionActive && hasVersion(submitted, version))) {
    return { outcome: 'already-submitted', warnings: [] };
  }
  if (isSubmissionActive) {
    throw new Error(
      `Another version is ${submitted.state}. Wait for it to be published or cancel it in the dashboard, then re-run this workflow.`,
    );
  }

  let { uploadState } = await request(`upload/v2/${item}:upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip' },
    body: zip,
  });
  for (let poll = 0; uploadState === 'IN_PROGRESS' && poll < maxPolls; poll++) {
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    uploadState = (await fetchStatus()).lastAsyncUploadState;
  }
  if (uploadState !== 'SUCCEEDED') throw new Error(`Upload did not succeed: ${uploadState}`);

  const { state, warningInfo } = await request(`v2/${item}:publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }),
  });
  return { outcome: 'submitted', state, warnings: warningInfo?.warnings ?? [] };
}
