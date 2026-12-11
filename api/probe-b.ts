export default {
  async fetch(req: Request): Promise<Response> {
    return Response.json({ ok: true, style: "fetch-object", path: new URL(req.url).pathname });
  },
};
