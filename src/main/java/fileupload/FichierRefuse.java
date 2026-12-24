package fileupload;

import java.io.IOException;

/** Fichier grossiste au-dela des limites : refuse en entier, jamais lu a moitie. Message affichable. */
public final class FichierRefuse extends IOException {

    private static final long serialVersionUID = 1L;

    FichierRefuse(String message) {
        super(message);
    }
}
