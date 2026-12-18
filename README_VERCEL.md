# ScholarGo — Vercel Frontend Package

This package contains the frontend files only. It intentionally excludes the Flask backend,
SQLite database and backups, API secrets, development environment, tests, and internal reports.

## Deploy to Vercel

1. Extract this ZIP.
2. Upload the extracted folder to a new GitHub repository (or copy its contents into a
   dedicated frontend repository).
3. In Vercel, choose **Add New → Project** and import that repository.
4. Use these settings:

   - Framework Preset: **Other**
   - Root Directory: **./** (the folder containing this `README.md` and `index.html`)
   - Build Command: **leave empty**
   - Install Command: **leave empty**
   - Output Directory: **.**

5. Click **Deploy**.

`index.html` is at the package root, so do not set the Root Directory to `frontend`.

## Important: backend is not deployed

This is a frontend-only deployment. The current frontend configuration still points API
requests to `http://localhost:5000` unless an API base URL is configured. That address is
not a hosted backend, so backend-dependent features will not work for public visitors yet.
The visual pages and static assets can still be deployed.

When the Flask backend is hosted later, configure the frontend's API base URL using the
`scholargo-api-base` meta tag in each HTML page (or the shared runtime configuration),
pointing to the hosted API origin. Do not put Gemini keys, OAuth client secrets, session
secrets, or database credentials in frontend files or Vercel client-side environment variables.

## Included

- Main homepage and all frontend pages
- CSS and JavaScript
- Brand, reviewer, and team images
- Favicon and legal text

## Excluded

- Flask/Python backend
- SQLite database and backups
- `.env` files and credentials
- Tests, virtual environments, caches, logs, and internal development reports
