/**
 * Public re-exports for the shared dashboard shell.
 *
 * Page-level code should import from here:
 *   import { DashboardShell, SidebarStatusRow, ThemeToggle, ... } from '../components/shell';
 */
export { shellTheme, SHELL_CSS } from './theme';
export { DashboardShell } from './DashboardShell';
export { Sidebar, type SidebarTab } from './Sidebar';
export {
  SidebarDivider,
  SidebarLabel,
  SidebarStatusRow,
  SidebarTabItem,
  SidebarButton,
} from './SidebarPrimitives';
export {
  ContentTopbar,
  TopbarStat,
  TopbarStatStrip,
  type BreadcrumbSegment,
} from './ContentTopbar';
export { ThemeStyles } from './ThemeStyles';
export { ThemeToggle } from './ThemeToggle';
export { SidebarAccountMenu } from './SidebarAccountMenu';
