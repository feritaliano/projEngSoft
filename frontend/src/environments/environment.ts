// Local development, E2E and CI; the deploy build replaces it with environment.deploy.ts (D70).
export const environment = {
  /** API origin. The paths of the contract (backend/openapi/openapi.json) already start with /api/v1. */
  apiRootUrl: 'http://localhost:3000',
};
