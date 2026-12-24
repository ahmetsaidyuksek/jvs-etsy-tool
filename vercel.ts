// Keep all other deployments on their project defaults, including after a merge to main.
const staging = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "preview";

export const config = {
  ...(staging ? { regions: ["dub1"] } : {}),
  "git": {
    "deploymentEnabled": { "**": false, "preview": true, "main": true }
  },
  "buildCommand": "if [ \"$VERCEL_ENV\" = preview ]; then DATABASE_URL=file:./preview-template.db npm run db:deploy || exit 1; fi; npm run build && node scripts/preview-business-scope.mjs",
  "crons": [
    { "path": "/api/cron/purge-trash", "schedule": "17 3 * * *" },
    { "path": "/api/cron/backup", "schedule": "0 4 * * 1" }
  ]
};
