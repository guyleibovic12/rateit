// Stands in for "next/server": the plain web classes are all the API uses.
export { Request as NextRequest, Response as NextResponse };
const { Request, Response } = globalThis;
