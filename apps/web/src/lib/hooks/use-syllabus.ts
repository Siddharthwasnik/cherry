import { useQuery } from "@tanstack/react-query";
import { syllabusApi } from "@/lib/endpoints";
import { useOpportunities } from "./use-opportunities";
import type { OpportunityListResponse } from "@/types";

export function useSyllabus(
  opportunityId: string,
  enabled = true
) {
  const { data: opportunities } = useOpportunities({});

  return useQuery({
    queryKey: ["syllabus", opportunityId],
    queryFn: async () => {
      const items = opportunities?.items ?? [];
      if (!items.length) return { subjects: [], totalQuestions: 0, topicsRevise: 0, topicsStrong: 0, topicsAverage: 0, topicsWeak: 0 };

      // Find the selected opportunity and fetch its syllabus
      const selected = items.find(
        (o: { id: string }) => o.id === opportunityId
      );
      if (!selected) return { subjects: [], totalQuestions: 0, topicsRevise: 0, topicsStrong: 0, topicsAverage: 0, topicsWeak: 0 };

      // Fetch subjects for this opportunity
      const response = await syllabusApi.index({ opportunityId: selected.id });
      const subjects = response.subjects ?? [];

      // Compute stats from all topics across all subjects
      let totalQuestions = 0;
      let topicsRevise = 0;
      let topicsStrong = 0;
      let topicsAverage = 0;
      let topicsWeak = 0;

      for (const subject of subjects) {
        for (const topic of subject.topics) {
          totalQuestions += topic.questionsSolved;
          if (topic.status === "revised") topicsRevise += 1;
          if (topic.strength === "strong") topicsStrong += 1;
          if (topic.strength === "average") topicsAverage += 1;
          if (topic.strength === "weak") topicsWeak += 1;
        }
      }

      return {
        subjects,
        totalQuestions,
        topicsRevise,
        topicsStrong,
        topicsAverage,
        topicsWeak,
      };
    },
    enabled: enabled && opportunityId.length > 0,
    staleTime: 30_000,
  });
}
