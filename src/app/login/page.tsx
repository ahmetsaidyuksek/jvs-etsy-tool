import { AuthScreen } from "./auth-screen";
export default function LoginPage({searchParams}:{searchParams: Promise<{add?:string;next?:string}>}) {
  return <AuthScreen query={searchParams}/>;
}
