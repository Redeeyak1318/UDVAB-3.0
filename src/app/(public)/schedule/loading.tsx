import { IndustrialStripes, LoadingIndicator } from "@/components/ui";

export default function LoadingSchedule() {
  return <main className="mx-auto grid min-h-64 w-[92%] content-center gap-6">
    <h1 className="flex items-center gap-3">Schedule <IndustrialStripes /></h1>
    <LoadingIndicator label="Loading schedule" />
  </main>;
}
