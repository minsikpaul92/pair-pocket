import {
  ArrowLeftRight,
  Banknote,
  Bus,
  GraduationCap,
  Gift,
  HeartPulse,
  Home,
  Landmark,
  LucideIcon,
  PiggyBank,
  Popcorn,
  Receipt,
  ShoppingBag,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
} from "lucide-react";

import { categoryI18nKey } from "@/lib/category-i18n";

const ICON_MAP: Record<string, LucideIcon> = {
  식비: Utensils,
  "주거/통신": Home,
  "교통/차량": Bus,
  "생활/쇼핑": ShoppingBag,
  "건강/의료": HeartPulse,
  "문화/취미": Popcorn,
  "경조사/선물": Gift,
  "투자/저축": PiggyBank,
  세금: Receipt,
  "자산 이동/카드": ArrowLeftRight,
  급여: Wallet,
  부수입: Banknote,
  정산: TrendingUp,
  "금융/기타": Landmark,
  교육: GraduationCap,
  "금융/수수료": Landmark,
  // legacy
  "자산 이동": ArrowLeftRight,
  "카페/간식": Utensils,
};

const ICON_MAP_BY_KEY: Record<string, LucideIcon> = {
  financeTax: Landmark,
  other: Tag,
};

export function categoryIcon(category: string): LucideIcon {
  if (ICON_MAP[category]) return ICON_MAP[category];
  const key = categoryI18nKey(category);
  if (key && ICON_MAP_BY_KEY[key]) return ICON_MAP_BY_KEY[key];
  return Tag;
}

export default function CategoryIcon({
  category,
  className,
}: {
  category: string;
  className?: string;
}) {
  const Icon = categoryIcon(category);
  return <Icon className={className} />;
}
