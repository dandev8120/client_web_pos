export interface DocumentationHeading {
  id: string;
  title: string;
  level: number;
  line: number;
}

export interface DocumentationGuide {
  slug: string;
  title: string;
  summary: string;
  markdown: string;
  headings: DocumentationHeading[];
}
