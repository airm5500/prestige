package rest.service.dto;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** Retour du 28/12 : edition du controle des achats, un seul bloc par grossiste, dates dans l'ordre demande. */
class LigneControleAchatGroupeCoherenceTest {

    private static final String[] NOMS = { "LABOREX-CI YOP", "Laborex-ci yop", "DPCI", "COPHARMED", "", null };

    @Test
    void unBlocParGrossisteEtOrdreGarde() {
        Random hasard = new Random(28122026L);
        for (int cas = 0; cas < 5000; cas++) {
            List<LigneControleAchat> lignes = new ArrayList<>();
            int n = hasard.nextInt(40);
            for (int i = 0; i < n; i++) {
                lignes.add(LigneControleAchat.de(EtatControlBon.builder().fournisseurLibelle(NOMS[hasard.nextInt(6)])
                        .intMHT(1).intTVA(0).intHTTC(1).strREFLIVRAISON(String.valueOf(1000 + i))
                        .bonLivraisonDetails(Collections.emptyList()).build()));
            }
            List<LigneControleAchat> avant = new ArrayList<>(lignes);
            LigneControleAchat.grouper(lignes);
            assertEquals(new HashSet<>(avant), new HashSet<>(lignes));
            assertEquals(n, lignes.size());
            Set<String> fermes = new HashSet<>();
            String courant = null;
            for (int i = 0; i < n; i++) {
                String g = cle(lignes.get(i));
                if (i == 0 || !g.equals(courant)) {
                    assertTrue(fermes.add(g), "bloc rouvert : " + g);
                    courant = g;
                }
            }
            for (String g : fermes) {
                assertEquals(refs(avant, g), refs(lignes, g));
            }
        }
    }

    private static String cle(LigneControleAchat l) {
        /* comme Jasper : absent et vide sont deux blocs */
        return l.getGrossiste() == null ? "(absent)" : l.getGrossiste();
    }

    private static List<String> refs(List<LigneControleAchat> l, String g) {
        return l.stream().filter(x -> cle(x).equals(g)).map(LigneControleAchat::getReference)
                .collect(Collectors.toList());
    }
}
