import AssistantScreen from '../../features/assistant/AssistantScreen';
import { useAuth } from '../../state/AuthContext';

export default function AssistantRoute() {
  const { account } = useAuth();
  return account ? <AssistantScreen key={account.id} /> : null;
}
