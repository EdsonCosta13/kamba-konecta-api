import dataSource from './data-source';
import {
  DEMO_ORGANIZATION_EMAIL,
  DEMO_PASSWORD,
  DEMO_VOLUNTEER_EMAIL,
  seed,
} from './seed';

// npm run seed            → aplica as migrações e insere os dados de demonstração (se ainda não existem)
// npm run seed -- --reset → apaga contas, organizações, oportunidades e candidaturas e volta a inserir
async function main() {
  const reset = process.argv.includes('--reset');
  await dataSource.initialize();
  try {
    await dataSource.runMigrations();
    const result = await seed(dataSource, { reset });
    if (result === 'skipped') {
      console.log(
        'Os dados de demonstração já existem. Para recomeçar: npm run seed -- --reset',
      );
    } else {
      console.log(
        'Dados de demonstração inseridos. Contas (palavra-passe: %s):',
        DEMO_PASSWORD,
      );
      console.log('  voluntário:  %s', DEMO_VOLUNTEER_EMAIL);
      console.log(
        '  organização: %s (Mar Limpo Angola)',
        DEMO_ORGANIZATION_EMAIL,
      );
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
