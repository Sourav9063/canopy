export function joinPath(dir: string, name: string): string {
  return dir.endsWith('/') ? dir + name : `${dir}/${name}`
}

export function dirName(path: string): string {
  return path.slice(0, Math.max(1, path.lastIndexOf('/')))
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

export function isInside(dir: string, path: string): boolean {
  return path === dir || path.startsWith(joinPath(dir, ''))
}

/** The path as Claude and the user write it: relative inside `root`, absolute elsewhere. */
export function relativePath(root: string, path: string): string {
  return isInside(root, path) && path !== root ? path.slice(joinPath(root, '').length) : path
}

/** `@path`, quoted where the path would otherwise end early. */
export function mention(relative: string, lines?: { first: number; last: number }): string {
  const range = !lines ? '' : lines.first === lines.last ? `#L${lines.first}` : `#L${lines.first}-${lines.last}`
  return /[\s"']/.test(relative) ? `@"${relative}${range}"` : `@${relative}${range}`
}
