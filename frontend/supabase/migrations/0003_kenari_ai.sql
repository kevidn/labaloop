-- LabaLoop: integrasi AI Kenari (job video AI nyata + status GAGAL)
-- Jalankan setelah 0001_init.sql dan 0002_products_videos.sql.

alter table public.video_jobs
  add column if not exists provider_model text,
  add column if not exists provider_job_id text,
  add column if not exists error text;

alter table public.video_jobs drop constraint if exists video_jobs_status_check;
alter table public.video_jobs
  add constraint video_jobs_status_check
  check (status in ('PROSES', 'SELESAI', 'GAGAL'));
