/** Ответ действует только до следующего запроса или отмены. */
export class LatestRequest {
  private revision = 0

  start(): () => boolean {
    const revision = ++this.revision
    return () => revision === this.revision
  }

  cancel(): void {
    this.revision++
  }
}
