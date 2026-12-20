/**
 * The tag vocabulary available to MDX authors.
 *
 * One entry per author-facing name, plus aliases for common documentation
 * markup. Each component owns its own DOM; styles/components.css owns
 * its appearance. Adding a component is one new .astro file and one line here —
 * page templates never change.
 */
import Accordion from './Accordion.astro';
import AccordionGroup from './AccordionGroup.astro';
import Answer from './Answer.astro';
import ApiRequestDetails from './ApiRequestDetails.astro';
import ApiResponseDetails from './ApiResponseDetails.astro';
import Ask from './Ask.astro';
import Badge from './Badge.astro';
import Banner from './Banner.astro';
import Button from './Button.astro';
import Callout from './Callout.astro';
import Card from './Card.astro';
import CardGroup from './CardGroup.astro';
import Check from './Check.astro';
import CodeBlock from './CodeBlock.astro';
import CodeGroup from './CodeGroup.astro';
import Chart from './Chart.astro';
import Color from './Color.astro';
import ColorItem from './ColorItem.astro';
import ColorRow from './ColorRow.astro';
import Column from './Column.astro';
import Columns from './Columns.astro';
import CTA from './CTA.astro';
import Danger from './Danger.astro';
import DataTable from './DataTable.astro';
import Decide from './Decide.astro';
import Endpoint from './Endpoint.astro';
import Examples from './Examples.astro';
import Expandable from './Expandable.astro';
import Flow from './Flow.astro';
import FlowBranch from './FlowBranch.astro';
import FlowStep from './FlowStep.astro';
import Frame from './Frame.astro';
import HeadingThree from './HeadingThree.astro';
import HeadingTwo from './HeadingTwo.astro';
import Hub from './Hub.astro';
import HubItem from './HubItem.astro';
import Icon from './Icon.astro';
import Info from './Info.astro';
import Mermaid from './Mermaid.astro';
import Note from './Note.astro';
import Option from './Option.astro';
import Outcome from './Outcome.astro';
import Panel from './Panel.astro';
import ParamField from './ParamField.astro';
import Pin from './Pin.astro';
import Pins from './Pins.astro';
import Prompt from './Prompt.astro';
import PromptNotes from './PromptNotes.astro';
import PromptPart from './PromptPart.astro';
import Question from './Question.astro';
import Quiz from './Quiz.astro';
import Quote from './Quote.astro';
import ResponseField from './ResponseField.astro';
import Side from './Side.astro';
import Stat from './Stat.astro';
import Stats from './Stats.astro';
import Step from './Step.astro';
import Steps from './Steps.astro';
import Tab from './Tab.astro';
import Tabs from './Tabs.astro';
import Tile from './Tile.astro';
import Tip from './Tip.astro';
import Tooltip from './Tooltip.astro';
import Tree from './Tree.astro';
import TreeFile from './TreeFile.astro';
import TreeFolder from './TreeFolder.astro';
import Update from './Update.astro';
import Versus from './Versus.astro';
import Tour from './Tour.astro';
import TourStop from './TourStop.astro';
import Matrix from './Matrix.astro';
import View from './View.astro';
import Visibility from './Visibility.astro';
import Warning from './Warning.astro';

/* MDX member expressions such as `<Color.Row>` resolve properties from the
   mapped component value. Keep the flat aliases too: they are friendlier to
   Astro authors and preserve existing content. */
const ColorNamespace = Object.assign(Color, { Row: ColorRow, Item: ColorItem });
const TreeNamespace = Object.assign(Tree, { Folder: TreeFolder, File: TreeFile });

export const mdxComponents = {
  Accordion,
  AccordionGroup,
  ApiRequestDetails,
  ApiResponseDetails,
  Badge,
  Banner,
  Button,
  Callout,
  Card,
  CardGroup,
  CTA,
  Chart,
  Check,
  CodeBlock,
  CodeGroup,
  Color: ColorNamespace,
  ColorItem,
  ColorRow,
  Column,
  Columns,
  Danger,
  DataTable,
  Versus,
  Tour,
  TourStop,
  Matrix,
  Side,
  Quiz,
  Quote,
  Stats,
  Stat,
  Question,
  Outcome,
  Option,
  Decide,
  Ask,
  Answer,
  Endpoint,
  Examples,
  Expandable,
  Flow,
  FlowBranch,
  FlowStep,
  Frame,
  Hub,
  HubItem,
  Icon,
  Info,
  Mermaid,
  Note,
  Panel,
  ParamField,
  Pin,
  Pins,
  Prompt,
  PromptNotes,
  PromptPart,
  ResponseField,
  Step,
  Steps,
  Tab,
  Tabs,
  Tile,
  Tip,
  Tooltip,
  Tree: TreeNamespace,
  TreeFile,
  TreeFolder,
  Update,
  View,
  Visibility,
  Warning,

  // Concise aliases for familiar documentation patterns.
  FileTree: TreeNamespace,
  Folder: TreeFolder,
  File: TreeFile,
  LinkButton: Button,
  RequestExample: Examples,
  ResponseExample: Examples,
  Response: ResponseField,

  // Headings get anchor links and copyable permalinks.
  h2: HeadingTwo,
  h3: HeadingThree,
};
