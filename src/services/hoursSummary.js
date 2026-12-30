// src/services/hoursSummary.js
// Calcula horas normales, extras y faltantes para cualquier periodo definido.

export function minutosAHoras(minutos) {
  return Number((Math.max(0, Number(minutos) || 0) / 60).toFixed(2));
}

export function calcularResumenPeriodo(minutosTrabajados, minutosObjetivo, habiaExtrasAntes = false) {
  const totalMin = Math.max(0, Number(minutosTrabajados) || 0);
  const objetivoMin = Math.max(0, Number(minutosObjetivo) || 0);

  const normalesMin = Math.min(totalMin, objetivoMin);
  const extrasMin = Math.max(0, totalMin - objetivoMin);
  const faltantesMin = Math.max(0, objetivoMin - totalMin);
  const porcentaje = objetivoMin > 0 ? Number(((totalMin / objetivoMin) * 100).toFixed(1)) : 0;

  return {
    minutos: {
      total: totalMin,
      objetivo: objetivoMin,
      normales: normalesMin,
      extras: extrasMin,
      faltantes: faltantesMin,
    },
    horas: {
      total: minutosAHoras(totalMin),
      objetivo: minutosAHoras(objetivoMin),
      normales: minutosAHoras(normalesMin),
      extras: minutosAHoras(extrasMin),
      faltantes: minutosAHoras(faltantesMin),
    },
    porcentaje,
    extrasReclasificadasANormales: extrasMin === 0 && habiaExtrasAntes && totalMin > 0,
  };
}

// Alias para mantener compatibilidad con rutas existentes
export function calcularResumenMensual(minutosTrabajados, minutosCupo, habiaExtrasAntes = false) {
  const base = calcularResumenPeriodo(minutosTrabajados, minutosCupo, habiaExtrasAntes);
  return {
    ...base,
    minutos: { ...base.minutos, cupo: base.minutos.objetivo },
    horas: { ...base.horas, cupo: base.horas.objetivo },
  };
}