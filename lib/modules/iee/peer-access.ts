/** Shared display rule. The server verifies both memberships before returning any items. */
export function canInspectPeer(viewerStatus: string | null | undefined, targetStatus: string | null | undefined): boolean {
  return (viewerStatus === "active" || viewerStatus === "finished")
    && (targetStatus === "active" || targetStatus === "finished");
}
