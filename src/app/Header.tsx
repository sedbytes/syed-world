import Prompt from "@/components/common/Prompt";
import Stdout from "@/components/common/Stdout";
import ThemeSwitcher from "@/components/common/ThemeSwitcher";
import NavLinks from "@/components/common/NavLinks";

async function getLatestCommitHash() {
  const token = process.env.GITHUB_ACCESS_TOKEN;
  try {
    const response = await fetch("https://api.github.com/repos/sedbytes/syed-world/commits/main", {
        method: "GET",
        headers: {
          ...(token ? { "Authorization": `Bearer ${token}` } : {}),
          "Accept": "application/vnd.github.VERSION.sha"
        },
        next: { revalidate: 86400 }
      });

    if (!response.ok) return "";
    return (await response.text()).slice(0, 7);
  } catch {
    return "";
  }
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
