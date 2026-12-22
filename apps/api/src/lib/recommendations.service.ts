/** 
 * Phase 5: Recommendations Service 
 * 
 * Thin wrapper providing recommendation types and logic for the API layer.
 * Generates syllabus topics, exam prep priorities, and skill gaps 
 * from extracted document data. 
 * 
 * Does not depend on Prisma - the caller provides extraction data. 
 */ 

import { identifySkillGaps } from "@cherry/shared";
import { z } from "zod"; 

/** 
 * Schema for the recommendations API response 
 */ 
export const RecommendationsResponseSchema = z.object({ 
  success: z.boolean(), 
  recommendations: z.object({ 
    syllabus: z.array( 
      z.object({ 
        id: z.string(), 
        title: z.string(), 
        description: z.string(), 
        priority: z.number(), 
      }) 
    ), 
    examPrep: z.array( 
      z.object({ 
        examId: z.string(), 
        examName: z.string(), 
        keyQuotes: z.array(z.string()), 
        priority: z.number(), 
      }) 
    ), 
    skillGaps: z.array( 
      z.object({ 
        skill: z.string(), 
        confidence: z.number(), 
        suggestion: z.string(), 
      }) 
    ), 
    sources: z.array( 
      z.object({ 
        documentId: z.string(), 
        title: z.string(), 
        priority: z.number(), 
      }) 
    ), 
  }), 
  generatedAt: z.string(), 
}); 

/** Recommendation response type */ 
export type RecommendationsResponse = z.infer<typeof RecommendationsResponseSchema>; 

/** 
 * Generate recommendations from source document extraction data. 
 * 
 * @param sourceDocuments - Array of source documents with extraction data 
 * @returns Structured recommendations for syllabus, exams, and skills 
 */ 
export function generateRecommendationsFromData( 
  sourceDocuments: Array<{ 
    id: string; 
    title: string; 
    extractionQuote: string | null; 
    evidenceQuote: string | null; 
    evidencePage: number | null; 
    evidenceLine: number | null; 
    extractionStatus: string; 
    dates?: Array<{ 
      dateValue: string; 
      dateType: string; 
      status: string; 
    }>; 
  }> 
): RecommendationsResponse { 
  if (!sourceDocuments.length) { 
    return { 
      success: false, 
      recommendations: { 
        syllabus: [], 
        examPrep: [], 
        skillGaps: [], 
        sources: [], 
      }, 
      generatedAt: new Date().toISOString(), 
    }; 
  } 

  // 1. Syllabus topics from quotes and evidence 
  const syllabusScores: Record<string, { title: string; count: number }> = {}; 

  sourceDocuments.forEach((doc) => { 
    const allText = [ 
      doc.extractionQuote, 
      doc.evidenceQuote, 
    ] 
      .filter(Boolean) 
      .join(" "); 

    // Extract capitalized phrases as potential topics 
    const capitalPhraseMatches = allText.match( 
      /[A-Z][a-zA-Z\s]{10,80}[.!?]?$/g 
    ); 

    if (capitalPhraseMatches) { 
      capitalPhraseMatches.forEach((match) => { 
        const key = match.trim().toLowerCase(); 
        if (key.length > 3) { 
          if (!syllabusScores[key]) { 
            syllabusScores[key] = { title: match.trim(), count: 0 }; 
          } 
          syllabusScores[key].count++; 
        } 
      }); 
    } 

    // Also extract from evidence quotes 
    if (doc.evidenceQuote) { 
      const eqMatches = doc.evidenceQuote.match( 
        /[A-Z][a-zA-Z\s]{10,80}[.!?]?$/g 
      ); 
      if (eqMatches) { 
        eqMatches.forEach((match) => { 
          const key = match.trim().toLowerCase(); 
          if (key.length > 3) { 
            if (!syllabusScores[key]) { 
              syllabusScores[key] = { title: match.trim(), count: 0 }; 
            } 
            syllabusScores[key].count++; 
          } 
        }); 
      } 
    } 
  }); 

  // Sort by frequency (higher count = higher priority) 
  const syllabusRecommendations = Object.entries(syllabusScores) 
    .sort((a, b) => b[1].count - a[1].count) 
    .slice(0, 20) 
    .map(([, info]) => ({ 
      id: crypto.randomUUID(), 
      title: info.title, 
      description: `Identified from ${info.count} source document(s)`, 
      priority: Math.max(5 - info.count, 1), 
    })); 

  // 2. Exam preparation recommendations 
  const examPrepRecommendations = sourceDocuments 
    .filter((doc) => !!doc.dates?.length) 
    .map((doc) => ({ 
      id: crypto.randomUUID(), 
      examId: "", 
      examName: doc.title, 
      keyQuotes: [ 
        doc.extractionQuote, 
        doc.evidenceQuote, 
      ] 
        .filter(Boolean) 
        .join(" ") 
        .split(". ") 
        .filter((q) => q.trim().length > 20) 
        .slice(0, 5), 
      priority: doc.extractionStatus === "approved" ? 5 : 3, 
    })); 

  // 3. Skill gap identification 
  const allExtractedText = sourceDocuments 
    .flatMap((doc) => [doc.extractionQuote, doc.evidenceQuote]) 
    .filter(Boolean) 
    .join(" "); 

  const skillGaps = identifySkillGaps(allExtractedText); 

  // 4. Source recommendations (rank by extraction quality) 
  const sourceRecommendations = sourceDocuments 
    .map((doc) => ({ 
      documentId: doc.id, 
      title: doc.title, 
      priority: doc.extractionStatus === "approved" ? 5 : doc.extractionStatus === "extracted" ? 3 : 1, 
    })); 

  return { 
    success: true, 
    recommendations: { 
      syllabus: syllabusRecommendations, 
      examPrep: examPrepRecommendations, 
      skillGaps, 
      sources: sourceRecommendations, 
    }, 
    generatedAt: new Date().toISOString(), 
  }; 
} 

export default { 
  generateRecommendationsFromData, 
  identifySkillGaps, 
}; 