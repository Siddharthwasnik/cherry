/** 
 * Phase 5: Recommendations Engine 
 * 
 * Shared recommendation types and logic used by the API layer. 
 */ 

import { z } from "zod"; 

/** A recommendation item with type, priority, and metadata */ 
export const RecommendationItemSchema = z.object({ 
  id: z.string().uuid(), 
  type: z.enum(["syllabus_topic", "exam_preparation", "skill_gap", "source_document"]), 
  title: z.string().min(1).max(200), 
  description: z.string().nullable(), 
  priority: z.number().int().min(1).max(5), 
}); 

export type RecommendationItem = z.infer<typeof RecommendationItemSchema>; 

/** A category of recommendations with a descriptive label */ 
export const RecommendationCategorySchema = z.object({ 
  key: z.enum(["syllabus", "exams", "skills", "sources"]), 
  label: z.string().min(1).max(100), 
  items: z.array(RecommendationItemSchema), 
  unreadCount: z.number().int().min(0), 
}); 

export type RecommendationCategory = z.infer<typeof RecommendationCategorySchema>; 

/** Source document recommendation based on extracted content */ 
export const SourceRecommendationSchema = z.object({ 
  documentId: z.string().uuid(), 
  title: z.string().min(1).max(200), 
  priority: z.number().int().min(1).max(5), 
}); 

export type SourceRecommendation = z.infer<typeof SourceRecommendationSchema>; 

/** Exam preparation recommendation based on extracted content */ 
export const ExamPrepRecommendationSchema = z.object({ 
  examId: z.string().uuid(), 
  examName: z.string().min(1).max(200), 
  priority: z.number().int().min(1).max(5), 
}); 

export type ExamPrepRecommendation = z.infer<typeof ExamPrepRecommendationSchema>; 

/** Skill gap identification based on extracted text 
 * 
 * Domain-specific skills for Indian engineering students and government job aspirants:
 * - Core programming: C, Java, Python, JavaScript, Go, Rust
 * - Web development: HTML, CSS, React, Node.js
 * - Database & Systems: DBMS, OS, Networks
 * - Govt exam aptitude: Quantitative, Reasoning, General Studies
 * - Cloud & DevOps: AWS, Docker, Kubernetes
 * - Data Structures & Algorithms
 * - ML & AI fundamentals
 */ 
export function identifySkillGaps( 
  text: string 
): Array<{ 
  skill: string; 
  confidence: number; 
  suggestion: string; 
}> { 
  const allSkills: Array<{ skill: string; confidence: number; suggestion: string }> = []; 

  // Domain-specific skills for engineering students & govt job aspirants
  const skillKeywords: Record<string, { keywords: string[]; suggestion: string }> = {
    // Core programming
    python: { keywords: ["python", "py"], suggestion: "Review Python syntax and practice coding exercises" },
    javascript: { keywords: ["javascript", "js", "react", "node"], suggestion: "Build a small full-stack application with MERN stack" },
    c: { keywords: ["c", "programming"], suggestion: "Learn C fundamentals and memory management" },
    java: { keywords: ["java", "javac"], suggestion: " Practice Java collections and streams exercises" },
    go: { keywords: ["go", "golang"], suggestion: "Go setup and basic web server setup" },
    rust: { keywords: ["rust"], suggestion: "Rust ownership model and cargo projects" },

    // Web development
    html: { keywords: ["html", "hypertext"], suggestion: "Build a responsive HTML5 layout with modern CSS" },
    css: { keywords: ["css", "stylesheet"], suggestion: "Master Flexbox and CSS Grid layouts" },
    react: { keywords: ["react", "useState", "useEffect"], suggestion: "Build a TODO list or quiz app with React" },
    nodejs: { keywords: ["node", "express"], suggestion: "Build a REST API with Node.js and Express" },

    // Database & Systems
    dbms: { keywords: ["database", "sql", "dbms", "postgres", "mysql"], suggestion: "SQL practice with schema design and query optimization" },
    os: { keywords: ["os", "operating system", "linux"], suggestion: "Linux commands and process management exercises" },
    networks: { keywords: ["network", "tcp/ip", "http", "https"], suggestion: "Network fundamentals and HTTP request/response analysis" },

    // Govt exam & aptitude
    quantitative_aptitude: { keywords: ["quantitative", "aptitude", "math", "aptitude"], suggestion: "Practice RS Aggarwal problems and mock tests" },
    reasoning: { keywords: ["reasoning", "logical", "analogy"], suggestion: "Practice seating arrangement and puzzle questions" },
    general_studies: { keywords: ["general", "studies", "gk", "current"], suggestion: "Read daily current affairs and Indian polity notes" },
    aptitude: { keywords: ["aptitude", "reasoning"], suggestion: "Solve previous year government exam papers" },

    // Cloud & DevOps
    aws: { keywords: ["aws", "cloud"], suggestion: "AWS free tier and S3 basics hands-on labs" },
    docker: { keywords: ["docker", "container"], suggestion: "Dockerfile creation and containerized app deployment" },
    kubernetes: { keywords: ["kubernetes", "k8s"], suggestion: "Minikube setup and pod management" },

    // Data structures & Algorithms
    "data structures": { keywords: ["data structure", "algorithm", "dsa"], suggestion: "Array and linked list problems on LeetCode/CodeChef" },
    algorithms: { keywords: ["algorithm", "algorithms"], suggestion: "Sorting, searching, and recursion problems" },

    // ML & AI (for engineering)
    "machine learning": { keywords: ["ml", "ai", "machine learning", "artificial intelligence"], suggestion: "Python ML basics with scikit-learn regression example" },
  };

  const lowerText = text.toLowerCase();

  for (const [skillName, skillInfo] of Object.entries(skillKeywords)) {
    const matches = skillInfo.keywords.filter((kw) => lowerText.includes(kw));
    if (matches.length > 0) {
      const confidence = Math.min(matches.length / 3, 1);
      if (confidence > 0.2) {
        allSkills.push({
          skill: skillName,
          confidence,
          suggestion: skillInfo.suggestion,
        });
      }
    }
  }

  // Sort by confidence descending and limit to 10
  return allSkills
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 10);
}