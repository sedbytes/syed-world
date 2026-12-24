import Prompt from "@/components/common/Prompt";
import Stdout from "@/components/common/Stdout";
import ThemeSwitcher from "@/components/common/ThemeSwitcher";
import NavLinks from "@/components/common/NavLinks";

// Latest commit hash of main. If GitHub rejects the token (401) retry once without it; rate limits
// (403/429) are not retried. Returns "" on any failure so GitHub being unavailable never breaks the build.
async function getLatestCommitHash() {
  let token: string | undefined = process.env.GITHUB_ACCESS_TOKEN;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch("https://api.github.com/repos/sedbytes/syed-world/commits/main", {
        method: "GET",
        headers: {
          ...(token ? { "Authorization": `Bearer ${token}` } : {}),
          "Accept": "application/vnd.github.VERSION.sha"
        },
        next: { revalidate: 86400 }
      });

      if (response.ok) {
        const hash = (await response.text()).trim();
        return /^[0-9a-f]{7,40}$/i.test(hash) ? hash.slice(0, 7) : "";
      }
      if (response.status === 401 && token) { token = undefined; continue; }
      return "";
    } catch {
      return "";
    }
  }
  return "";
}

export default async function Header() {
  const latestCommitHash = await getLatestCommitHash();

  return (
    <nav className="m-8 flex flex-row items-start md:m-16">
      <div className="flex-1 space-y-2">
        <Stdout commitHash={latestCommitHash} />
        <Prompt />
      </div>

      <div className="flex items-center gap-4">
        <NavLinks mobileOnly />
        <ThemeSwitcher />
      </div>
    </nav>
  );
}
