# Setup
1. Supabase: run db/schema.sql in the SQL editor. Authentication: add one admin user, then turn off new sign-ups.
2. Render (Web Service, root `backend`): build `pip install -r requirements.txt`,
   start `uvicorn main:app --host 0.0.0.0 --port $PORT`. Set the variables in backend/.env.example.
   Keep the service_role key only here.
3. Render (Static Site, root `frontend`): build `npm install && npm run build`, publish directory `dist`.
   Set the variables in frontend/.env.example (anon key only). VITE_API_URL is the backend URL, no trailing slash.
4. Set FRONTEND_URL on Render to the static site URL, without a trailing slash.
5. Put the shop name in BillView in frontend/src/main.jsx.
