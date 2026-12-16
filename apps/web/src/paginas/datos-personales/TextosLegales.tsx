import {
  PLANTILLA_AUTORIZACION,
  PLANTILLA_POLITICA,
  VARIABLES_DATOS,
  pendientesTextoDatos,
  resolverTextoDatos,
  variablesNoAdmitidas,
} from '@zulu/shared';
import { useRef, useState } from 'react';
import Col from 'react-bootstrap/Col';
import Row from 'react-bootstrap/Row';
import Tab from 'react-bootstrap/Tab';
import Tabs from 'react-bootstrap/Tabs';
import type { Textos } from '@/api/datos-personales';
import { DialogoConfirmacion } from '@/componentes/Dialogo';
import { Editor } from '@/componentes/editor/Editor';
import type { ControlEditor } from '@/componentes/editor/EditorDocumento';
import { VistaDocumento } from '@/componentes/editor/VistaDocumento';
import { Alerta, Boton, Campo, Etiqueta } from '@/componentes/ui';

const DOCUMENTOS = [
  { campo: 'politica', titulo: 'Política de tratamiento de datos', plantilla: PLANTILLA_POLITICA },
  { campo: 'autorizacion', titulo: 'Texto de autorización', plantilla: PLANTILLA_AUTORIZACION },
] as const;
type CampoTexto = (typeof DOCUMENTOS)[number]['campo'];

/** Editor visual de los textos legales, con variables de la copropiedad, plantilla base y vista previa. */
export function TextosLegales({
  actual,
  editar,
  onGuardar,
  cargando,
}: {
  actual: Textos;
  editar: boolean;
  onGuardar: (t: object) => void;
  cargando: boolean;
}) {
  const [t, setT] = useState({
    version: '',
    politica: actual.politica,
    autorizacion: actual.autorizacion,
    aprobadoPor: '',
  });
  const [activo, setActivo] = useState<CampoTexto>('politica');
  const [restaurar, setRestaurar] = useState(false);
  const editores = {
    politica: useRef<ControlEditor>(null),
    autorizacion: useRef<ControlEditor>(null),
  };
  const resueltos = {
    politica: resolverTextoDatos(t.politica, actual.valores),
    autorizacion: resolverTextoDatos(t.autorizacion, actual.valores),
  };
  const ajenas = variablesNoAdmitidas(`${t.politica}\n${t.autorizacion}`);
  const pendientes = pendientesTextoDatos(`${resueltos.politica}\n${resueltos.autorizacion}`);
  const documento = DOCUMENTOS.find((d) => d.campo === activo)!;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar(t);
      }}
    >
      <div className="mb-3">
        <Etiqueta tono={actual.aprobadoPor ? 'ok' : 'aviso'}>
          {actual.aprobadoPor
            ? `Versión ${actual.version} · aprobada por ${actual.aprobadoPor}`
            : `Versión ${actual.version} · pendiente de aprobación`}
        </Etiqueta>
      </div>
      <Tabs activeKey={activo} onSelect={(k) => setActivo(k as CampoTexto)} className="mb-3">
        {DOCUMENTOS.map((d) => (
          <Tab key={d.campo} eventKey={d.campo} title={d.titulo}>
            <div id={`texto-${d.campo}-rotulo`} className="visually-hidden">
              {d.titulo}
            </div>
            <Editor
              id={`texto-${d.campo}`}
              rotulo={`texto-${d.campo}-rotulo`}
              control={editores[d.campo]}
              valor={t[d.campo]}
              soloLectura={!editar}
              alCambiar={(valor) => setT((previo) => ({ ...previo, [d.campo]: valor }))}
            />
          </Tab>
        ))}
      </Tabs>

      {editar && (
        <div className="mb-3">
          <h3 className="h6">Variables</h3>
          <p className="small text-body-secondary mb-2">
            Se insertan donde esté el cursor y se reemplazan con los datos del perfil de la
            copropiedad.
          </p>
          <div className="d-flex flex-wrap gap-2">
            {VARIABLES_DATOS.map((v) => (
              <Boton
                key={v.clave}
                variante="secundario"
                title={actual.valores[v.clave] ?? 'Sin dato en el perfil de la copropiedad'}
                onClick={() => editores[activo].current?.insertar(`{{${v.clave}}}`)}
              >
                {v.etiqueta}
              </Boton>
            ))}
            <Boton variante="enlace" onClick={() => setRestaurar(true)}>
              Usar plantilla base
            </Boton>
          </div>
        </div>
      )}

      {ajenas.length > 0 && (
        <Alerta tono="error" className="mb-3">
          Variables no admitidas: {ajenas.join(', ')}
        </Alerta>
      )}
      {editar && pendientes.length > 0 && (
        <Alerta tono="aviso" className="mb-3">
          Antes de aprobar falta completar: {pendientes.join(', ')}.
        </Alerta>
      )}

      <Row className="g-3">
        <Col xs={12}>
          <h3 className="h6">Vista previa: {documento.titulo.toLowerCase()}</h3>
          <VistaDocumento texto={resueltos[activo]} etiqueta="Vista previa" />
        </Col>
        {actual.aprobadoPor && actual.politicaFinal && actual.autorizacionFinal && (
          <Col xs={12}>
            <details>
              <summary>Texto oficial aprobado (versión {actual.version})</summary>
              <VistaDocumento
                texto={(activo === 'politica' ? actual.politicaFinal : actual.autorizacionFinal)}
                etiqueta="Texto oficial aprobado"
              />
            </details>
          </Col>
        )}
        {editar && (
          <>
            <Campo
              className="col-md-3"
              etiqueta="Nueva versión"
              required
              maxLength={40}
              value={t.version}
              onChange={(e) => setT({ ...t, version: e.target.value })}
            />
            <Campo
              className="col-md-5"
              etiqueta="Aprobado por (vacío si aún es borrador)"
              value={t.aprobadoPor}
              onChange={(e) => setT({ ...t, aprobadoPor: e.target.value })}
            />
            <div className="col-12">
              <Boton
                type="submit"
                cargando={cargando}
                disabled={ajenas.length > 0 || (!!t.aprobadoPor && pendientes.length > 0)}
              >
                Guardar versión
              </Boton>
            </div>
          </>
        )}
      </Row>

      <DialogoConfirmacion
        abierto={restaurar}
        titulo="Usar plantilla base"
        textoConfirmar="Reemplazar"
        onConfirmar={() => {
          setT((previo) => ({ ...previo, [activo]: documento.plantilla }));
          setRestaurar(false);
        }}
        onCerrar={() => setRestaurar(false)}
      >
        Se reemplazará lo escrito en «{documento.titulo}» por la plantilla base. No se guarda hasta
        que use «Guardar versión».
      </DialogoConfirmacion>
    </form>
  );
}
