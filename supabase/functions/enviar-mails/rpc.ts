/** PostgREST puede responder sin cuerpo a un RPC que retorna void. */
export async function decodeRpcResponse<T>(response: Response): Promise<T> {
  const body = await response.text();
  return (body ? JSON.parse(body) : null) as T;
}
