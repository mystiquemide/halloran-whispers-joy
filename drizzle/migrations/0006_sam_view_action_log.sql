CREATE TABLE public.sam_view_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.sam_view_actions TO service_role;
ALTER TABLE public.sam_view_actions ENABLE ROW LEVEL SECURITY;
CREATE INDEX sam_view_actions_request_idx ON public.sam_view_actions(request_id);