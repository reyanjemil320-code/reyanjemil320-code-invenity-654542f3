export default async function handler(req: Request): Promise<Response> {
  return Response.json({ ok: true, style: "plain-function", path: new URL(req.url).pathname });
}
