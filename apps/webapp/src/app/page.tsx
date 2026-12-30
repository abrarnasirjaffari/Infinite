import { InfiniteWorkspace } from "@/components/InfiniteWorkspace";
import { WorkspaceErrorBoundary } from "@/components/WorkspaceErrorBoundary";

export default function HomePage() {
  return (
    <WorkspaceErrorBoundary>
      <InfiniteWorkspace />
    </WorkspaceErrorBoundary>
  );
}
