import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reference Java du test du script outils/officine/reprendre-principal-clients-assures.sql (capitale, 02/12) : lit un
 * lien par ligne « compte, id, statut, priorite, ro, type d'organisme, creation (ms) » separes par des tabulations
 * (« - » pour une valeur absente) et ecrit, par compte, le lien que l'ecran reprend comme assurance principale
 * (ClientServiceImpl.principalDeRepli), ou « - » si aucun.
 *
 * Lancement : java -cp target/classes;target/prestige/WEB-INF/lib/* src/test/e2e/outils/PrincipalDeRepliLot.java &lt; liens
 */
public class PrincipalDeRepliLot {

    public static void main(String[] args) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        Map<String, List<dal.TCompteClientTiersPayant>> parCompte = new LinkedHashMap<>();
        for (String l = in.readLine(); l != null; l = in.readLine()) {
            if (l.trim().isEmpty()) {
                continue;
            }
            String[] c = l.split("\t", -1);
            dal.TCompteClientTiersPayant lien = new dal.TCompteClientTiersPayant(c[1]);
            lien.setStrSTATUT(c[2]);
            lien.setIntPRIORITY("-".equals(c[3]) ? null : Integer.valueOf(c[3]));
            lien.setBISRO("-".equals(c[4]) ? null : "1".equals(c[4]));
            dal.TTiersPayant tp = new dal.TTiersPayant("TP-" + c[1]);
            tp.setLgTYPETIERSPAYANTID("-".equals(c[5]) ? null : new dal.TTypeTiersPayant(c[5]));
            lien.setLgTIERSPAYANTID(tp);
            lien.setDtCREATED("-".equals(c[6]) ? null : new Date(Long.parseLong(c[6])));
            parCompte.computeIfAbsent(c[0], k -> new ArrayList<>()).add(lien);
        }
        StringBuilder sortie = new StringBuilder();
        parCompte.forEach((compte, liens) -> {
            dal.TCompteClientTiersPayant choisi = rest.service.impl.ClientServiceImpl.principalDeRepli(liens);
            sortie.append(compte).append('\t').append(choisi == null ? "-" : choisi.getLgCOMPTECLIENTTIERSPAYANTID())
                    .append('\n');
        });
        System.out.print(sortie);
    }
}
