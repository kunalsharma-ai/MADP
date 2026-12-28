import { panelShot } from '@/lib/panel-shot';

export const GET = (req: Request, ctx: { params: Promise<{ id: string }> }) => panelShot('social-follows', req, ctx);
