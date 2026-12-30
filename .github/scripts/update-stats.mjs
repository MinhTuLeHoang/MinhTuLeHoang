import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const LOGIN = process.env.GITHUB_LOGIN || 'MinhTuLeHoang';
const TOKEN = process.env.GITHUB_TOKEN;
const CAREER_START = { year: 2022, month: 4 }; // May 2022 (0-indexed month)
const OUTPUT_PATH = resolve('assets/stats.svg');
const BANNER_PATH = resolve('assets/banner.svg');
const README_PATH = resolve('README.md');

if (!TOKEN) {
  console.error('Missing GITHUB_TOKEN environment variable.');
  process.exit(1);
}

const QUERY = `
  query ($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(ownerAffiliations: OWNER, first: 100, after: $cursor) {
        totalCount
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          stargazerCount
        }
      }
      contributionsCollection {
        contributionCalendar {
          totalContributions
        }
      }
    }
  }
`;

async function graphql(variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      'User-Agent': `${LOGIN}-profile-stats-updater`,
    },
    body: JSON.stringify({ query: QUERY, variables }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub GraphQL error ${res.status}: ${text}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data.user;
}

function getExperienceYearsValue(now = new Date()) {
  let years = now.getUTCFullYear() - CAREER_START.year;
  if (now.getUTCMonth() < CAREER_START.month) {
    years -= 1;
  }
  return Math.max(1, years);
}

function getExperienceYears(now = new Date()) {
  return `${getExperienceYearsValue(now)}+ yrs`;
}

function formatNumber(n) {
  return n.toLocaleString('en-US');
}

function renderStatsSvg({ experience, contributions, repos, stars }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="148" viewBox="0 0 900 148" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="900" y2="148" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0D131A"/>
      <stop offset="100%" stop-color="#111A24"/>
    </linearGradient>
    <style>
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
      .sans { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    </style>
  </defs>

  <rect x="1" y="1" width="898" height="146" rx="16" fill="url(#bg)" stroke="#94A3B8" stroke-opacity="0.2" stroke-width="1.5"/>

  <!-- Card 1 -->
  <rect x="20" y="20" width="200" height="108" rx="12" fill="#14E2C1" fill-opacity="0.06" stroke="#14E2C1" stroke-opacity="0.28"/>
  <text x="40" y="50" fill="#14E2C1" font-size="11.5" font-weight="600" class="mono">EXPERIENCE</text>
  <text x="40" y="88" fill="#F8FAFC" font-size="34" font-weight="800" class="sans">${experience}</text>
  <text x="40" y="110" fill="#94A3B8" font-size="12" class="sans">ZaloPay · VNG Corp</text>

  <!-- Card 2 -->
  <rect x="240" y="20" width="200" height="108" rx="12" fill="#38BDF8" fill-opacity="0.06" stroke="#38BDF8" stroke-opacity="0.28"/>
  <text x="260" y="50" fill="#38BDF8" font-size="11.5" font-weight="600" class="mono">CONTRIBUTIONS</text>
  <text x="260" y="88" fill="#F8FAFC" font-size="34" font-weight="800" class="sans">${formatNumber(contributions)}</text>
  <text x="260" y="110" fill="#94A3B8" font-size="12" class="sans">Commits in last year</text>

  <!-- Card 3 -->
  <rect x="460" y="20" width="200" height="108" rx="12" fill="#FF7A59" fill-opacity="0.06" stroke="#FF7A59" stroke-opacity="0.28"/>
  <text x="480" y="50" fill="#FF7A59" font-size="11.5" font-weight="600" class="mono">REPOSITORIES</text>
  <text x="480" y="88" fill="#F8FAFC" font-size="34" font-weight="800" class="sans">${formatNumber(repos)}</text>
  <text x="480" y="110" fill="#94A3B8" font-size="12" class="sans">Web, CLI, Android &amp; AI</text>

  <!-- Card 4 -->
  <rect x="680" y="20" width="200" height="108" rx="12" fill="#F5B942" fill-opacity="0.06" stroke="#F5B942" stroke-opacity="0.28"/>
  <text x="700" y="50" fill="#F5B942" font-size="11.5" font-weight="600" class="mono">STARS EARNED</text>
  <text x="700" y="88" fill="#F8FAFC" font-size="34" font-weight="800" class="sans">${formatNumber(stars)}</text>
  <text x="700" y="110" fill="#94A3B8" font-size="12" class="sans">Across public repos</text>
</svg>
`;
}

async function main() {
  let cursor = null;
  let totalRepos = 0;
  let totalStars = 0;
  let totalContributions = 0;

  while (true) {
    const user = await graphql({ login: LOGIN, cursor });
    if (!user) throw new Error(`User "${LOGIN}" not found.`);

    if (cursor === null) {
      totalRepos = user.repositories.totalCount;
      totalContributions = user.contributionsCollection.contributionCalendar.totalContributions;
    }

    for (const repo of user.repositories.nodes) {
      totalStars += repo.stargazerCount;
    }

    if (!user.repositories.pageInfo.hasNextPage) break;
    cursor = user.repositories.pageInfo.endCursor;
  }

  const years = getExperienceYearsValue();
  const stats = {
    experience: getExperienceYears(),
    contributions: totalContributions,
    repos: totalRepos,
    stars: totalStars,
  };

  console.log('Fetched stats:', stats);

  const nextSvg = renderStatsSvg(stats);
  writeIfChanged(OUTPUT_PATH, nextSvg, 'assets/stats.svg');

  try {
    const prevBanner = readFileSync(BANNER_PATH, 'utf8');
    const nextBanner = prevBanner.replace(
      /SENIOR FE DEV · \d+\+ YRS EXP/,
      `SENIOR FE DEV · ${years}+ YRS EXP`
    );
    writeIfChanged(BANNER_PATH, nextBanner, 'assets/banner.svg');
  } catch (err) {
    console.warn('Could not update assets/banner.svg:', err.message);
  }

  try {
    const prevReadme = readFileSync(README_PATH, 'utf8');
    const nextReadme = prevReadme
      .replace(
        /experience: "\d+\+ years \(since May 2022\)"/,
        `experience: "${years}+ years (since May 2022)"`
      )
      .replace(
        /alt="GitHub Highlights: \d+\+ years experience, [\d,]+ contributions, [\d,]+ repositories, [\d,]+ stars"/,
        `alt="GitHub Highlights: ${years}+ years experience, ${formatNumber(totalContributions)} contributions, ${formatNumber(totalRepos)} repositories, ${formatNumber(totalStars)} stars"`
      );
    writeIfChanged(README_PATH, nextReadme, 'README.md');
  } catch (err) {
    console.warn('Could not update README.md:', err.message);
  }
}

function writeIfChanged(filePath, nextContent, label) {
  let prevContent = '';
  try {
    prevContent = readFileSync(filePath, 'utf8');
  } catch {
    // file does not exist yet
  }
  if (prevContent === nextContent) {
    console.log(`${label} is already up to date.`);
    return;
  }
  writeFileSync(filePath, nextContent, 'utf8');
  console.log(`Updated ${filePath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
