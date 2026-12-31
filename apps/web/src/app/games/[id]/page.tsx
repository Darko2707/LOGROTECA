import GameDetailClient from '@/components/GameDetailClient';

export function generateStaticParams() {
  return [
    { id: 'game-fnv' },
    { id: 'game-re2' },
    { id: 'game-bl1' },
    { id: 'game-ark' },
  ];
}

export default function GameDetailPage() {
  return <GameDetailClient />;
}
