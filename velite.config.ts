import { defineCollection, defineConfig, s } from 'velite';

import rehypePrettyCode from 'rehype-pretty-code';
import rehypeSlug from 'rehype-slug';
import remarkToc from 'remark-toc';
import remarkEmoji from 'remark-emoji';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// All GitHub API access for the build lives here so the number of requests stays small:
// one commits request per repo plus one repo-listing request per owner (for star counts),
// i.e. ~1.3 requests per project instead of ~3. Unauthenticated GitHub allows 60/hour per IP.
let requestCount = 0;

// Fetches JSON from the GitHub API. Retries network errors and 5xx, retries without the token
// if GitHub rejects it, and does NOT retry rate limits (403/429), since that only burns quota.
// Returns null on failure so a GitHub hiccup doesn't fail the whole build.
const githubFetch = async (path: string): Promise<any | null> => {
  let token = process.env.GITHUB_ACCESS_TOKEN;
  let lastError = 'unknown error';

  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(1000 * 2 ** (attempt - 1));

    try {
      requestCount++;
      const resp = await fetch(`https://api.github.com/${path}`, {
        headers: {
          ...(token ? { "Authorization": `Bearer ${token}` } : {}),
          "accept": "application/vnd.github+json"
        }
      });
      const data = await resp.json();

      if (resp.ok) return data;

      lastError = `${resp.status} ${(data && data.message) || resp.statusText}`;
      if (resp.status === 401 && token) { token = undefined; continue; }
      if (resp.status < 500) break;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }

  console.warn(`GitHub request failed for ${path}: ${lastError}`);
  return null;
}

// Star counts for every repo of an owner, from a single request (cached per owner).
const ownerStars = new Map<string, Promise<Map<string, number> | null>>();
const getStars = async (repo: string) => {
  const [owner, name] = repo.split('/');
  if (!ownerStars.has(owner)) {
    ownerStars.set(owner, (async () => {
      const list = await githubFetch(`users/${owner}/repos?per_page=100`);
      return Array.isArray(list) ? new Map<string, number>(list.map((r: any) => [r.full_name.toLowerCase(), r.stargazers_count])) : null;
    })());
  }
  const stars = (await ownerStars.get(owner))?.get(repo.toLowerCase());
  if (stars !== undefined) return stars;
  // Not in the first 100 repos (or listing failed): ask for the repo directly.
  const data = await githubFetch(`repos/${repo}`);
  return typeof data?.stargazers_count === 'number' ? data.stargazers_count : null;
}

// One request returns the latest commit (first) and, up to the limit, the initial commit (last).
const getCommits = async (repo: string) => {
  const data = await githubFetch(`repos/${repo}/commits?page=1&per_page=1000`); // 1000 is a good enough limit for now
  return Array.isArray(data) && data.length > 0 ? data : null;
}

const projects = defineCollection({
  name: 'Project',
  pattern: 'projects/*.yml',
  schema: s
    .object({
      name: s.string(),
      tagline: s.string(),
      // GitHub repo ("owner/name"). Leave it out for a project whose code isn't public, and set website instead.
      repo: s.string().optional(),
      website: s.string().url().optional(),
      category: s.string(),
      tech: s.array(s.string())
    })
    .transform(async (data, { addIssue }) => {
      const repo = data.repo;
      if (!repo && !data.website) {
        addIssue({ code: 'custom', message: 'A project needs a repo or a website' });
        return null as never;
      }
      const [commits, stars] = repo ? await Promise.all([getCommits(repo), getStars(repo)]) : [null, null];

      // Fallback (epoch) sorts the project last on /projects rather than failing the build.
      const fallbackDate = new Date(0).toISOString();
      const latest = commits?.[0];

      return {
        ...data,
        url: repo ? `https://github.com/${repo}` : data.website!,
        initialCommit: commits ? commits[commits.length - 1].commit.committer.date : fallbackDate,
        latestCommitDate: latest ? latest.commit.committer.date : fallbackDate,
        latestCommit: latest ? {
          hash: String(latest.sha).slice(0, 7),
          message: String(latest.commit.message).split("\n")[0],
        } : null,
        stars,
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
  complete: () => { console.log(`GitHub API requests made by velite: ${requestCount}`); },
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
