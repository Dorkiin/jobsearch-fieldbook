import { compareJobs } from './compare.mjs';

self.onmessage = ({ data }) => {
  const result = compareJobs(data.jobs,data.preferences,data.experience);
  self.postMessage(result);
};
