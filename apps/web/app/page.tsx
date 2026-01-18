import Image from 'next/image';
import Link from 'next/link';
import { Card, Button } from '../components/ui';

export default function HomePage() {
  return (
    <div className="space-y-10">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Image src="/isotipo.png" alt="UZEED" width={52} height={52} />
          <div>
            <div className="text-2xl font-semibold">UZEED</div>
            <div className="text-white/60 text-sm">Members · Feed · Paywall</div>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href="/login"><Button variant="secondary">Ingresar</Button></Link>
          <Link href="/register"><Button>Crear cuenta</Button></Link>
        </div>
      </header>

      <Card className="p-8">
        <div className="grid md:grid-cols-2 gap-8 items-center">
          <div className="space-y-4">
            <h1 className="text-4xl font-semibold leading-tight">Un feed premium con acceso por suscripción</h1>
            <p className="text-white/70">Demo funcional: login, paywall, posts, y pagos Khipu (notify + validación servidor).</p>
            <div className="flex gap-2">
              <Link href="/feed"><Button>Ver feed</Button></Link>
              <Link href="/dashboard"><Button variant="secondary">Mi dashboard</Button></Link>
            </div>
            <p className="text-xs text-white/50">Dominio final: uzeed.cl · API: api.uzeed.cl</p>
          </div>
          <div className="rounded-3xl bg-white/5 border border-white/10 p-6">
            <div className="text-sm text-white/70">Incluye</div>
            <ul className="mt-3 space-y-2 text-white/80">
              <li>• Sesiones seguras (cookie httpOnly)</li>
              <li>• Paywall por fecha de expiración</li>
              <li>• Admin panel para subir posts</li>
              <li>• Storage local con interfaz para S3</li>
            </ul>
          </div>
        </div>
      </Card>

      <footer className="text-center text-white/40 text-sm">© {new Date().getFullYear()} UZEED</footer>
    </div>
  );
}
