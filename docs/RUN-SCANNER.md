# Run the scanning worker on your own computer

Processes waiting uploads with full ClamAV scanning, at no hosting cost. Files are only processed while it is running.

Needs: Windows with Docker Desktop, about 4 GB of memory free for Docker, and an internet connection.

1. Download this repository (GitHub: Code, then Download ZIP) and unzip it.
2. Start Docker Desktop.
3. Double-click `START-SCANNER.cmd`. The first time, paste the Supabase `service_role` key (Supabase dashboard, Project Settings, API keys) into the file that opens.
4. Wait for `Private media worker ready`. The first start takes several minutes.

`.env.worker.local` holds a key with full database access. Keep it on your own computer, never share or commit it, and delete it if the computer is lost or shared (then rotate the key in Supabase).

To redraw existing previews (for example after a watermark change), run `START-SCANNER.cmd` once, then double-click `REBUILD-PREVIEWS.cmd`. It replaces preview files only.
