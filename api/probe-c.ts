export default function handler(req: unknown, res: { status: (n: number) => { json: (o: unknown) => void } }): void {
  res.status(200).json({ ok: true, style: "req-res" });
}
