import { defineCollection, defineConfig, s } from 'velite';

import rehypePrettyCode from 'rehype-pretty-code';
import rehypeSlug from 'rehype-slug';
import remarkToc from 'remark-toc';
import remarkEmoji from 'remark-emoji';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Fetches commits, retrying transient failures (rate limits, 5xx, network errors) and
// retrying without the token if GitHub rejects it. Returns null if commits can't be
// fetched so a GitHub API hiccup doesn't fail the whole build.
const getCommits = async (repo: string) => {
  let token = process.env.GITHUB_ACCESS_TOKEN;
  let lastError = 'unknown error';

  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await sleep(1000 * 2 ** (attempt - 1));

    try {
      const resp = await fetch(`https://api.github.com/repos/${repo}/commits?page=1&per_page=1000`, { // 1000 is a good enough limit for now
        method: 'GET',
        headers: {
          ...(token ? { "Authorization": `Token ${token}` } : {}),
          "accept": "application/vnd.github+json"
        }
      });

      const data = await resp.json();

      if (resp.ok && Array.isArray(data) && data.length > 0) return data;

      lastError = (data && typeof data === 'object' && 'message' in data) ? data.message : resp.statusText;

      // A bad/expired token fails even for public repos; fall back to unauthenticated access.
      if (resp.status === 401 && token) token = undefined;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }

  console.warn(`Failed to fetch commits for ${repo}: ${lastError}. Falling back to default dates.`);
  return null;
}

const projects = defineCollection({
  name: 'Project',
  pattern: 'projects/*.yml',
  schema: s
    .object({
      name: s.string(),
      tagline: s.string(),
      repo: s.string(),
      category: s.string(),
      tech: s.array(s.string())
    })
    .transform(async data => {
      const commits = await getCommits(data.repo);

      // Fallback (epoch) sorts the project last on /projects rather than failing the build.
      const fallbackDate = new Date(0).toISOString();
      const latestCommitDate = commits ? commits[0].commit.committer.date : fallbackDate;
      const initialCommit = commits ? commits[commits.length - 1].commit.committer.date : fallbackDate;

      return {
        ...data,
        url: `https://github.com/${data.repo}`,
        initialCommit,
        latestCommitDate,
      }
    })
});

const posts = defineCollection({
  name: 'Post',
  pattern: 'posts/**/*.mdx',
  schema: s
    .object({
      title: s.string().max(99),
      slug: s.slug('posts'),
      description: s.excerpt(),
      category: s.enum(["guide", "programming"]),
      date: s.isodate(),
      cover: s.image().optional(),
      metadata: s.metadata(),
      toc: s.toc(),
      content: s.mdx({gfm: true}),
      draft: s.boolean().default(false)
    })
    .transform(data => ({ ...data, permalink: `/blog/${data.slug}` })),
});

export default defineConfig({
  collections: {
    posts,
    projects
  },
  mdx: {
    rehypePlugins: [rehypeSlug, [rehypePrettyCode, {
      theme: {
        "tokyo-night": "tokyo-night",
        "tokyo-night-light": "github-light",
        "gruvbox": "gruvbox-dark-hard",
        "catppuccin": "catppuccin-mocha",
        "github-dark": "github-dark",
        "hacker": "monokai",
      },
    }]],
    remarkPlugins: [remarkToc, remarkEmoji as any]
  }
})
