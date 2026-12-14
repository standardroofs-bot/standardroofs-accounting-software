import fs from "fs";
import path from "path";

/**
 * Resolves the true repository/app root even when Next.js standalone server
 * executes `process.chdir(__dirname)` into `.next/standalone`.
 */
export function getProjectRootDir(): string {
  const cwd = process.cwd();
  const normalized = cwd.replace(/\\/g, "/").replace(/\/+$/, "");
  if (normalized.endsWith("/.next/standalone")) {
    return path.resolve(cwd, "..", "..");
  }
  return cwd;
}

/**
 * Returns all directories where an uploaded file in `subFolder` should be persisted
 * so it survives `.next/standalone` rebuilds while remaining immediately readable.
 */
export function getUploadWriteDirs(subFolder: string): string[] {
  const cwd = process.cwd();
  const projectRoot = getProjectRootDir();
  const candidates = [
    path.join(projectRoot, "uploads", subFolder),
    path.join(projectRoot, "public", "uploads", subFolder),
    path.join(cwd, "uploads", subFolder),
    path.join(cwd, "public", "uploads", subFolder),
  ];
  return Array.from(new Set(candidates.map((dir) => path.resolve(dir))));
}

/**
 * Resolves an uploaded file across both `uploads/` and `public/uploads/`
 * under `process.cwd()`, the project root, and parent directories, with path-traversal protection.
 */
export function resolveUploadFile(segments: string[]): {
  found: boolean;
  filePath: string;
  invalidTraversal: boolean;
} {
  const cwd = process.cwd();
  const projectRoot = getProjectRootDir();
  const candidateRoots = Array.from(
    new Set([
      path.resolve(projectRoot, "uploads"),
      path.resolve(projectRoot, "public", "uploads"),
      path.resolve(projectRoot, ".next", "standalone", "uploads"),
      path.resolve(projectRoot, ".next", "standalone", "public", "uploads"),
      path.resolve(cwd, "uploads"),
      path.resolve(cwd, "public", "uploads"),
      path.resolve(cwd, "..", "uploads"),
      path.resolve(cwd, "..", "public", "uploads"),
      path.resolve(cwd, "..", "..", "uploads"),
      path.resolve(cwd, "..", "..", "public", "uploads"),
    ])
  );

  const safeSegments = segments.map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });

  const fallbackPath = path.resolve(candidateRoots[0], ...safeSegments);
  for (const root of candidateRoots) {
    const candidate = path.resolve(root, ...safeSegments);
    if (!candidate.startsWith(root + path.sep) && candidate !== root) {
      return { found: false, filePath: fallbackPath, invalidTraversal: true };
    }
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return { found: true, filePath: candidate, invalidTraversal: false };
    }
  }

  return { found: false, filePath: fallbackPath, invalidTraversal: false };
}
