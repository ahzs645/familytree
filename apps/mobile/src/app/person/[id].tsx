import { useLocalSearchParams, useRouter } from 'expo-router';
import { Loading } from '@/components/layout';
import { PersonView } from '@/features/people/PersonView';
import { useTree } from '@/state/tree';

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready } = useTree();
  const router = useRouter();
  if (!ready) return <Loading />;
  return <PersonView id={id} onOpenPerson={(next) => router.push({ pathname: '/person/[id]', params: { id: next } })} />;
}
